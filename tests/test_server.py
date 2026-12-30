import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from server import app, init_db


def sample_plan():
    names = ["HTML", "CSS", "JavaScript", "React"]
    return {
        "summary": "Build your foundations.",
        "path": {
            "intro": "Build interfaces.",
            "nodes": [{"skill": name, "prerequisites": names[index - 1:index] if index else []} for index, name in enumerate(names)],
            "projects": ["Build a website"], "jobs": ["Frontend Developer"], "questions": ["Describe your project."],
        },
        "weeks": [{"title": f"Week {index + 1}", "focus": "Practice a skill.", "skills": [name], "deliverable": "Build a page."} for index, name in enumerate(names)],
    }


class FakeGeminiClient:
    response_data = {"candidates": [{"content": {"parts": [{"text": "A useful plan."}]}}]}
    last_request = None
    last_timeout = None

    def __init__(self, **kwargs):
        type(self).last_timeout = kwargs.get("timeout")

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        pass

    async def post(self, url, **kwargs):
        type(self).last_request = (url, kwargs)
        return httpx.Response(200, json=self.response_data, request=httpx.Request("POST", url))


class CoachTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        patcher = patch("server.DB_PATH", Path(self.directory.name) / "test.sqlite3")
        patcher.start()
        self.addCleanup(patcher.stop)
        init_db()
        self.client = TestClient(app)
        self.client.post("/api/register", json={"name": "Test", "email": "test@example.com", "password": "a-good-test-password"})
        self.payload = {"task": "roadmap", "role": "Frontend Developer", "skills": ["HTML"], "content": "CSS requires HTML"}

    def test_missing_key_and_invalid_input_are_reported(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": ""}):
            response = self.client.post("/api/coach", json=self.payload)
        self.assertEqual(response.status_code, 503)
        self.assertIn("not configured", response.json()["detail"])
        self.assertEqual(self.client.post("/api/coach", json={**self.payload, "task": "invalid"}).status_code, 422)

    def test_gemini_request_is_server_side_and_response_is_returned(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key", "GEMINI_MODEL": "test-model"}), patch("server.httpx.AsyncClient", FakeGeminiClient):
            response = self.client.post("/api/coach", json={**self.payload, "task": "resume", "content": "CSS requires HTML"}, headers={"origin": "http://testserver"})
        self.assertEqual(response.json(), {"text": "A useful plan."})
        url, request = FakeGeminiClient.last_request
        self.assertIn("test-model:generateContent", url)
        self.assertEqual(request["headers"]["x-goog-api-key"], "test-key")
        self.assertIn("CSS requires HTML", request["json"]["contents"][0]["parts"][0]["text"])
        self.assertNotIn("test-key", response.text)

    def test_slow_gemini_requests_have_more_time_without_automatic_retry(self):
        class TimeoutGeminiClient(FakeGeminiClient):
            calls = 0

            async def post(self, url, **kwargs):
                type(self).calls += 1
                raise httpx.ReadTimeout("Timed out")

        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch("server.httpx.AsyncClient", TimeoutGeminiClient):
            response = self.client.post("/api/coach", json={**self.payload, "task": "resume", "content": "Example resume"})
        self.assertEqual(response.status_code, 504)
        self.assertEqual(TimeoutGeminiClient.calls, 1)
        self.assertEqual(TimeoutGeminiClient.last_timeout.read, 120.0)
        self.assertEqual(TimeoutGeminiClient.last_timeout.connect, 10.0)
        self.assertIn("try again", response.json()["detail"].lower())

    def test_roadmap_returns_four_validated_weeks(self):
        plan = sample_plan()
        provider_response = {"candidates": [{"content": {"parts": [{"text": json.dumps(plan)}]}}]}
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch("server.httpx.AsyncClient", FakeGeminiClient), patch.object(FakeGeminiClient, "response_data", provider_response):
            response = self.client.post("/api/coach", json=self.payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"plan": plan})
        config = FakeGeminiClient.last_request[1]["json"]["generationConfig"]
        self.assertEqual(config["responseMimeType"], "application/json")
        self.assertIn("weeks", config["responseJsonSchema"]["properties"])
        self.assertIn("path", config["responseJsonSchema"]["properties"])

    def test_roadmap_rejects_mismatched_skills_and_dependency_order(self):
        for change in ("unknown", "reversed"):
            plan = sample_plan()
            if change == "unknown":
                plan["weeks"][0]["skills"] = ["Unrelated skill"]
            else:
                plan["weeks"].reverse()
            provider_response = {"candidates": [{"content": {"parts": [{"text": json.dumps(plan)}]}}]}
            with self.subTest(change=change), patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch("server.httpx.AsyncClient", FakeGeminiClient), patch.object(FakeGeminiClient, "response_data", provider_response):
                response = self.client.post("/api/coach", json=self.payload)
            self.assertEqual(response.status_code, 502)

    def test_unified_plan_is_saved_with_account(self):
        profile = {"name": "Test", "role": "Frontend Developer", "skills": [], "roadmaps": {"Frontend Developer": sample_plan()}}
        self.assertEqual(self.client.put("/api/profile", json=profile).status_code, 200)
        self.assertEqual(self.client.get("/api/me").json()["profile"]["roadmaps"], profile["roadmaps"])

    def test_incomplete_roadmap_is_rejected(self):
        for value in ("not json", json.dumps({"summary": "Plan", "weeks": []})):
            provider_response = {"candidates": [{"content": {"parts": [{"text": value}]}}]}
            with self.subTest(value=value), patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch("server.httpx.AsyncClient", FakeGeminiClient), patch.object(FakeGeminiClient, "response_data", provider_response):
                response = self.client.post("/api/coach", json=self.payload)
            self.assertEqual(response.status_code, 502)
            self.assertIn("incomplete roadmap", response.json()["detail"])

    def test_role_detection_returns_validated_custom_path(self):
        role = {"role": "Architect", "path": {"intro": "Design buildings.", "nodes": [
            {"skill": "Drawing", "prerequisites": []},
            {"skill": "Design", "prerequisites": ["Drawing"]},
            {"skill": "Planning", "prerequisites": ["Design"]},
            {"skill": "Modeling", "prerequisites": ["Design"]},
        ], "projects": ["Design a small building"], "jobs": ["Junior Architect"], "questions": ["Describe a design project."]}}
        provider_response = {"candidates": [{"content": {"parts": [{"text": json.dumps(role)}]}}]}
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch("server.httpx.AsyncClient", FakeGeminiClient), patch.object(FakeGeminiClient, "response_data", provider_response):
            response = self.client.post("/api/detect-role", json={"query": "I want to design buildings"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), role)
        self.assertIn("design buildings", FakeGeminiClient.last_request[1]["json"]["contents"][0]["parts"][0]["text"])
        profile = {"name": "Test", "role": role["role"], "skills": [], "completedProjects": {}, "rolePaths": {role["role"]: role["path"]}, "roadmaps": {}}
        self.assertEqual(self.client.put("/api/profile", json=profile).status_code, 200)
        self.assertEqual(self.client.get("/api/me").json()["profile"], profile)

    def test_role_detection_rejects_bad_graphs(self):
        path = {"intro": "Test", "nodes": [{"skill": name, "prerequisites": []} for name in ("A", "B", "C", "D")], "projects": ["Project"], "jobs": ["Job"], "questions": ["Question"]}
        for requirements in (["missing"], ["A"]):
            path["nodes"][0]["prerequisites"] = requirements
            provider_response = {"candidates": [{"content": {"parts": [{"text": json.dumps({"role": "Example", "path": path})}]}}]}
            with self.subTest(requirements=requirements), patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch("server.httpx.AsyncClient", FakeGeminiClient), patch.object(FakeGeminiClient, "response_data", provider_response):
                response = self.client.post("/api/detect-role", json={"query": "I want a career in design"})
            self.assertEqual(response.status_code, 502)
            self.assertIn("invalid skill path", response.json()["detail"])

    def test_profile_rejects_invalid_generated_path(self):
        profile = {"name": "Test", "role": "Architect", "skills": [], "rolePaths": {
            "Architect": {"intro": "Design", "nodes": [
                {"skill": "A", "prerequisites": ["B"]},
                {"skill": "B", "prerequisites": ["A"]},
                {"skill": "C", "prerequisites": []},
                {"skill": "D", "prerequisites": []},
            ], "projects": ["Project"], "jobs": ["Role"], "questions": ["Question"]},
        }}
        self.assertEqual(self.client.put("/api/profile", json=profile).status_code, 422)

    def test_cross_origin_and_empty_reviews_are_rejected(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}):
            self.assertEqual(self.client.post("/api/coach", json=self.payload, headers={"origin": "https://example.com"}).status_code, 403)
            self.assertEqual(self.client.post("/api/coach", json={**self.payload, "task": "resume", "content": " "}).status_code, 422)

    def test_empty_model_response_is_explicit(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch("server.httpx.AsyncClient", FakeGeminiClient), patch.object(FakeGeminiClient, "response_data", {"candidates": []}):
            response = self.client.post("/api/coach", json=self.payload)
        self.assertEqual(response.status_code, 502)
        self.assertIn("no usable text", response.json()["detail"])

    def test_invalid_provider_response_is_reported(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch("server.httpx.AsyncClient", FakeGeminiClient), patch.object(FakeGeminiClient, "response_data", {"candidates": [None]}):
            response = self.client.post("/api/coach", json=self.payload)
        self.assertEqual(response.status_code, 502)
        self.assertIn("invalid response", response.json()["detail"])

    def test_only_public_assets_are_served(self):
        self.assertEqual(self.client.get("/").status_code, 200)
        self.assertEqual(self.client.get("/script.js").status_code, 200)
        self.assertNotEqual(self.client.get("/server.py").status_code, 200)
        self.assertNotEqual(self.client.get("/.env").status_code, 200)


class AccountTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        patcher = patch("server.DB_PATH", Path(self.directory.name) / "test.sqlite3")
        patcher.start()
        self.addCleanup(patcher.stop)
        init_db()
        self.client = TestClient(app)

    def test_registration_login_logout_and_profile_isolation(self):
        self.assertEqual(self.client.get("/api/me").status_code, 401)
        self.assertEqual(self.client.post("/api/coach", json={"task": "roadmap", "role": "test", "skills": []}).status_code, 401)
        self.assertEqual(self.client.post("/api/detect-role", json={"query": "I want to design buildings"}).status_code, 401)
        first = {"name": "First", "email": "first@example.com", "password": "first-test-password"}
        response = self.client.post("/api/register", json=first)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["profile"]["skills"], [])
        self.assertIn("HttpOnly", response.headers["set-cookie"])
        profile = {"name": "First", "role": "Frontend Developer", "skills": ["HTML"], "completedProjects": {}, "rolePaths": {}, "roadmaps": {}}
        self.assertEqual(self.client.put("/api/profile", json=profile).status_code, 200)
        self.assertEqual(self.client.post("/api/logout").status_code, 200)
        self.assertEqual(self.client.get("/api/me").status_code, 401)
        self.assertEqual(self.client.post("/api/login", json={"email": first["email"], "password": "incorrect-password"}).status_code, 401)
        self.assertEqual(self.client.post("/api/login", json=first).json()["profile"], profile)
        self.client.post("/api/logout")
        second = {"name": "Second", "email": "second@example.com", "password": "second-test-password"}
        self.assertEqual(self.client.post("/api/register", json=second).json()["profile"]["skills"], [])
        self.assertEqual(self.client.get("/api/me").json()["profile"]["name"], "Second")
        self.assertEqual(self.client.post("/api/register", json=first).status_code, 409)

    def test_cross_origin_account_mutation_is_rejected(self):
        result = self.client.post("/api/register", headers={"origin": "https://example.com"}, json={"name": "Test", "email": "test@example.com", "password": "test-password"})
        self.assertEqual(result.status_code, 403)


class ConfigurationTests(unittest.TestCase):
    def test_dotenv_is_loaded_and_environment_takes_precedence(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            shutil.copyfile(Path(__file__).resolve().parents[1] / "server.py", root / "server.py")
            (root / ".env").write_text("GEMINI_API_KEY=local-test-key\n", encoding="utf-8")
            env = os.environ.copy()
            env.pop("GEMINI_API_KEY", None)
            env.pop("PYTHON_DOTENV_DISABLED", None)
            command = [sys.executable, "-c", "import os, server; print(os.environ.get('GEMINI_API_KEY'))"]
            loaded = subprocess.run(command, cwd=root, env=env, capture_output=True, text=True, check=True)
            self.assertEqual(loaded.stdout.strip(), "local-test-key")
            env["GEMINI_API_KEY"] = "environment-test-key"
            overridden = subprocess.run(command, cwd=root, env=env, capture_output=True, text=True, check=True)
            self.assertEqual(overridden.stdout.strip(), "environment-test-key")


if __name__ == "__main__":
    unittest.main()
