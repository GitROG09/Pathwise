# Pathwise

Pathwise is a career-planning prototype with prerequisite-aware learning paths, skill-gap analysis, interview practice, resume review, and role suggestions. It uses a FastAPI backend and Google's Gemini API for optional coaching.

## Run locally (Windows PowerShell)

Use Python 3.11 or newer. After cloning the repository, open a terminal in the project folder:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Open `.env` in your editor and add your own key from [Google AI Studio](https://aistudio.google.com/apikey):

```text
GEMINI_API_KEY=your-key-here
```

Save the file, then start the server:

```powershell
.\.venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000. Restart the server after changing `.env`. Without a key, the roadmap and local tools still work; AI buttons report that Gemini is not configured. The default model is `gemini-3.1-flash-lite`; optionally set `GEMINI_MODEL` in `.env` to a Gemini Generate Content model available to your account. Environment variables already set in the terminal take precedence over `.env`.

Gemini requests allow up to 120 seconds of inactivity while waiting for a response, with a 10-second connection timeout. If a request times out, try again; a retry may use additional API quota. The app does not automatically retry or send your text again.

`.env` is ignored by Git and must never be committed or shared; `.env.example` contains no secret and is safe to commit. Everyone who clones the repository needs their own `.env` and API key. Never put a key in frontend code.

## How it works

- The roadmap's role dropdown switches among the built-in roles and roles saved for your account. Describe a career goal in the roadmap to let Gemini identify a role and create a skill pathway for it; the goal is sent to Google after confirmation. Generated roles are saved with your profile. Existing skills are retained when switching roles.
- Built-in roles have curated skill graphs; generated paths are checked for valid, acyclic prerequisites but their content may still be inaccurate. A skill becomes available when its prerequisites are marked as known; completing it updates the saved profile. Prior knowledge can be entered directly, even if its prerequisites have not been added. The project unlocks when every target skill is known.
- Create an account with an email and password to access your own profile. Profiles, password hashes, and session records are stored in the local server's `pathwise.sqlite3` database, which is ignored by Git. Accounts belong to that installation and cannot be recovered if the database is deleted. Existing browser-only demo profiles are not imported.
- AI coaching is explicitly requested by the user. The selected role, skills, and the text or roadmap context shown in the relevant feature are sent through the backend to Google's Gemini API. Skill cards stay hidden until a four-week plan is generated. The skill graph and weekly flow come from one validated response: every skill is scheduled exactly once, and prerequisites cannot be scheduled after dependent skills. Plans are saved per role with your account; switching roles restores the matching plan. Regenerating a plan resets that role's project completion because its project may change. Avoid sending sensitive personal information. Pasted resume text and interview answers are not persisted by Pathwise.
- Role recommendations are example titles, not live listings. Skill matches are self-reported, not assessments of proficiency. AI responses can be inaccurate and should be reviewed.
- Skill analysis uses the saved roadmap for the selected role, not a separate AI response. It shows self-reported coverage, ready skills, prerequisite gaps, and matching week labels. Ready skills are prioritized by the number of unlearned downstream skills that depend on them. Search or filter the pathway and mark ready skills as learned; progress is saved to your profile. Without a generated plan, the tab shows your existing toolkit and a prompt to generate a roadmap rather than speculative gaps.
- Job Matches displays suggested titles for your selected career direction, with title filtering and optional location-based searches on LinkedIn or Indeed. Links open external job searches; Pathwise does not fetch vacancies or invent employer requirements or match scores. With a saved roadmap, the application toolkit shows that pathway's self-reported skill coverage and gaps. Without one, titles remain available but coverage is not estimated. Search preferences are not persisted; title and location are sent to the chosen board only when a search link is opened.
- Interview Prep offers role-specific question navigation, a STAR guide, word/character counts, a local reflection checklist, and optional Gemini feedback. Drafts are kept only in the current browser tab's memory, separately for each role and question; switching questions or tabs in the workspace retains them, while refreshing or signing out clears them. Editing an answer clears outdated feedback, including pending responses. Draft counts indicate answers started, not proficiency. The local checklist does not send answers to a provider or assess their quality; AI feedback sends the current question and answer after confirmation.
- Resume Studio provides a plain-text editor, live role-keyword insights, a local heading/evidence checklist, optional Gemini review, and **Print / Save as PDF**. PDF export prints only your resume text on a clean A4 layout, preserving line breaks and Unicode with automatic page wrapping. In the print dialog choose **Save as PDF** and disable browser headers and footers. If VS Code's embedded browser does not open a print dialog, open Pathwise in Chrome or Edge. Export stays local and requires no extra dependency. The temporary print document is removed after printing/canceling or signing out. Keyword checks ignore case and avoid matches inside longer words; mentions are not verified skills or employer-specific matches. The same draft is retained in tab memory while changing roles or workspace pages, but refresh/sign-out clears it. Editing clears stale reviews, including pending AI responses. Local checks do not assess PDF layout, ATS compatibility, or hiring likelihood; no resume text is persisted by the app.

The server is designed for a local hackathon demo, not public deployment: it has no password recovery, email verification, login rate limiting, or production hosting controls. Do not expose it publicly without adding those protections, HTTPS, and an appropriate privacy policy. Google Fonts and LinkedIn job searches require an internet connection.


## Architecture and implementation

Pathwise uses a small browser frontend and a FastAPI service. The browser
renders the roadmap and workspace features; the backend owns account
authentication, profile persistence, validation, and requests to Gemini.

| Layer | Implementation | Responsibility |
|---|---|---|
| Browser UI | `index.html`, `styles.css`, `script.js` | Dashboard, roadmap, skill analysis, job-search links, interview prep, resume tools and browser-side draft state |
| API and application | `server.py` | FastAPI routes, request validation, account/session handling, Gemini requests and static asset serving |
| Domain validation | Pydantic models in `server.py` | Skill graph constraints, prerequisite validation and four-week schedule validation |
| Persistence | SQLite in `pathwise.sqlite3` | Account records, password hashes, profile JSON and hashed session tokens |
| AI integration | Gemini Generate Content API via `httpx` | Optional custom-role detection, roadmap generation, interview feedback and resume feedback |
| Tests | `tests/test_server.py` | API, account/session, provider-response, roadmap validation and static-asset checks |

### Roadmap validation

Built-in role pathways are defined in the frontend. Generated role pathways
and four-week plans are validated on the server with Pydantic before they are
returned or saved. Skill names must be unique, prerequisites must refer to
listed skills, and dependency graphs must be acyclic. A generated four-week
plan must schedule every pathway skill exactly once and cannot place a
prerequisite after a dependent skill. These checks validate structure, not
whether the recommended skills or learning sequence are educationally correct.

The skill-match percentage is a count of self-reported skills that match the
selected pathway. It is not a proficiency score, competency assessment, or
prediction of employability. Prerequisite readiness is derived from the
configured graph and the learner's own marked skills.

### Account and data handling

Passwords are stored as Werkzeug password hashes. Session tokens are generated
randomly; only their SHA-256 hashes are stored in SQLite. The browser receives
an HttpOnly, SameSite=Strict cookie with a seven-day lifetime. The database is
local to the server installation and is not a hosted account service. Deleting
the database removes the local accounts and their saved profiles.

AI requests are made from the backend, so the Gemini key is not placed in
frontend code. The user must explicitly confirm before sending a career goal,
roadmap context, interview answer or resume text to Gemini. The resume and
interview drafts are held in browser-tab memory and are not persisted by the
application; profile information and generated roadmaps are saved in SQLite.
Review the content before sending it to an external provider.

### Scope and limitations

- Built-in pathways and job titles are curated examples, not live labour-market
  data. Job-board links open external searches; Pathwise does not retrieve
  vacancies or verify employer requirements.
- AI-generated pathways, coaching and feedback can be inaccurate. Schema and
  dependency validation catch malformed structures, not factual or pedagogical
  errors.
- Resume keyword checks detect text mentions only. They do not verify skills,
  parse a PDF, assess layout, measure ATS compatibility or predict hiring.
- Interview and resume local checklists are reflection aids, not validated
  assessments.
- The local SQLite setup has no password recovery, email verification, login
  rate limiting or production deployment controls. It is not ready for
  untrusted public deployment without additional security and operational work.


## Tests

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests
```
