const roles = {
  "Product Designer": {
    skills: ["Figma", "User Research", "Wireframing", "Prototyping", "Design Systems", "Communication"],
    intro: "Shape thoughtful digital experiences that make people's lives easier.",
    projects: ["Redesign an everyday app experience", "Create a case study from research to prototype", "Build a small design system"],
    jobs: ["Junior Product Designer", "UX Designer", "UI Designer"],
    questions: ["Walk me through a design project you're proud of. What was your process?", "How would you handle conflicting feedback from stakeholders?", "How do you know whether a design solves the right problem?"]
  },
  "Frontend Developer": {
    skills: ["HTML", "CSS", "JavaScript", "React", "Accessibility", "Git"],
    intro: "Build useful, accessible interfaces that people enjoy using.",
    projects: ["Build a responsive portfolio website", "Create an accessible interactive dashboard", "Ship a React app with a public API"],
    jobs: ["Junior Frontend Developer", "Frontend Developer", "Web Developer"],
    questions: ["Tell me about a frontend project you built and a challenge you overcame.", "How do you make a website accessible and responsive?", "How would you investigate a slow-loading page?"]
  },
  "Data Analyst": {
    skills: ["Excel", "SQL", "Python", "Data Visualization", "Statistics", "Communication"],
    intro: "Turn messy data into clear insights and better decisions.",
    projects: ["Explore a public dataset and share your findings", "Build an interactive business dashboard", "Write a SQL analysis of customer trends"],
    jobs: ["Junior Data Analyst", "Business Analyst", "Data Analyst"],
    questions: ["Walk me through an analysis where your findings informed a decision.", "How do you check a dataset for quality issues?", "How would you explain a complex finding to a non-technical audience?"]
  },
  "Product Manager": {
    skills: ["User Research", "Product Strategy", "Data Analysis", "Prioritization", "Communication", "Agile"],
    intro: "Bring people and ideas together to build products that matter.",
    projects: ["Write a product brief for a real user problem", "Prioritize a feature backlog with clear reasoning", "Create a product metrics dashboard"],
    jobs: ["Associate Product Manager", "Product Analyst", "Junior Product Manager"],
    questions: ["Tell me about a time you had to prioritize competing needs.", "How would you decide what to build next?", "How would you measure the success of a new feature?"]
  }
};

const prerequisites = {
  "Product Designer": { "Figma": [], "User Research": [], "Wireframing": ["User Research"], "Prototyping": ["Figma", "Wireframing"], "Design Systems": ["Figma", "Prototyping"], "Communication": [] },
  "Frontend Developer": { "HTML": [], "CSS": ["HTML"], "JavaScript": ["HTML"], "React": ["JavaScript"], "Accessibility": ["HTML", "CSS"], "Git": [] },
  "Data Analyst": { "Excel": [], "SQL": [], "Python": [], "Data Visualization": ["Excel", "Statistics"], "Statistics": [], "Communication": [] },
  "Product Manager": { "User Research": [], "Product Strategy": ["User Research", "Data Analysis"], "Data Analysis": [], "Prioritization": ["Product Strategy"], "Communication": [], "Agile": ["Prioritization"] }
};
const pageTitles = { overview: "Overview", roadmap: "My roadmap", skills: "Skill analysis", jobs: "Job matches", interview: "Interview prep", resume: "Resume studio" };
let profile = null;
let questionIndex = 0;
const interviewDrafts = new Map();
let resumeDraft = "";
let authMode = "login";
let sessionVersion = 0;
let savingProfile = false;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function icon(name) { return `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`; }
function availableRoles() { return [...Object.keys(roles), ...Object.keys(profile.rolePaths || {})]; }
function roleOptions() { return availableRoles().map(role => `<option value="${escapeHtml(role)}"${role === profile.role ? " selected" : ""}>${escapeHtml(role)}</option>`).join(""); }
function currentPlan() { return profile.roadmaps?.[profile.role]; }
function roleData() {
  if (currentPlan()) {
    const path = currentPlan().path;
    return { ...path, skills: path.nodes.map(node => node.skill) };
  }
  if (Object.hasOwn(roles, profile.role)) return roles[profile.role];
  const path = profile.rolePaths[profile.role];
  return { ...path, skills: path.nodes.map(node => node.skill) };
}
function roleGraph() {
  if (currentPlan()) return Object.fromEntries(currentPlan().path.nodes.map(node => [node.skill, node.prerequisites]));
  if (Object.hasOwn(prerequisites, profile.role)) return prerequisites[profile.role];
  return Object.fromEntries(profile.rolePaths[profile.role].nodes.map(node => [node.skill, node.prerequisites]));
}
function hasSkill(skill) { return profile.skills.some(own => own.trim().toLowerCase() === skill.toLowerCase()); }
function matchedSkills() { return roleData().skills.filter(hasSkill); }
function missingSkills() { return roleData().skills.filter(skill => !hasSkill(skill)); }
function score() { return Math.round(matchedSkills().length / roleData().skills.length * 100); }
function orderedSkills() {
  const graph = roleGraph();
  const ordered = [], visiting = new Set(), visited = new Set();
  function visit(skill) {
    if (visiting.has(skill)) throw new Error(`Cyclic skill dependency: ${skill}`);
    if (visited.has(skill)) return;
    if (!Object.hasOwn(graph, skill)) throw new Error(`Unknown skill dependency: ${skill}`);
    visiting.add(skill);
    graph[skill].forEach(visit);
    visiting.delete(skill);
    visited.add(skill);
    ordered.push(skill);
  }
  roleData().skills.forEach(visit);
  return ordered;
}
function unmetPrerequisites(skill) { return roleGraph()[skill].filter(required => !hasSkill(required)); }
function readySkills() { return orderedSkills().filter(skill => !hasSkill(skill) && !unmetPrerequisites(skill).length); }
async function saveProfile(nextProfile) {
  if (savingProfile) {
    alert("A profile update is already in progress. Please try again.");
    return false;
  }
  savingProfile = true;
  const version = sessionVersion;
  try {
    const result = await api("/api/profile", { method: "PUT", body: JSON.stringify(nextProfile) });
    if (version !== sessionVersion) return false;
    profile = result.profile;
    return true;
  } catch (error) {
    alert(`Could not save your profile: ${error.message}`);
    return false;
  } finally {
    savingProfile = false;
  }
}
async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...options.headers } });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(typeof data.detail === "string" ? data.detail : "Please check your information and try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}
function setAuthMode(mode) {
  authMode = mode;
  const registering = mode === "register";
  document.getElementById("auth-title").textContent = registering ? "Let's get started." : "Welcome back.";
  document.getElementById("auth-description").textContent = registering ? "Create your own space to plan what's next." : "Sign in to pick up right where you left off.";
  document.getElementById("auth-name-group").hidden = !registering;
  document.getElementById("auth-name").required = registering;
  document.getElementById("auth-password").autocomplete = registering ? "new-password" : "current-password";
  document.getElementById("auth-submit").innerHTML = `${registering ? "Create your account" : "Sign in to your account"} <span>→</span>`;
  document.getElementById("auth-error").textContent = "";
  document.querySelectorAll("[data-auth-mode]").forEach(button => button.classList.toggle("active", button.dataset.authMode === mode));
}
function showWorkspace(data) {
  sessionVersion++;
  profile = data.profile;
  questionIndex = 0;
  interviewDrafts.clear();
  resumeDraft = "";
  clearResumePrint();
  document.getElementById("auth-form").reset();
  document.getElementById("auth-shell").hidden = true;
  document.querySelector(".app-shell").hidden = false;
  render();
}
function showAuth() {
  sessionVersion++;
  profile = null;
  interviewDrafts.clear();
  resumeDraft = "";
  clearResumePrint();
  document.querySelector(".app-shell").hidden = true;
  document.getElementById("auth-shell").hidden = false;
  document.getElementById("profile-dialog").close();
  setAuthMode("login");
}
function pageHeading(kicker, title, description, right = "") {
  return `<div class="page-heading"><div><span class="eyebrow">${kicker}</span><h1>${title}</h1><p>${description}</p></div>${right}</div>`;
}
function skillBars() {
  return roleData().skills.slice(0, 3).map((skill, i) => {
    const matched = hasSkill(skill);
    return `<div><div class="skill-label"><span>${escapeHtml(skill)}</span><span>${matched ? "Added" : "To explore"}</span></div><div class="progress ${["", "mint", "peach"][i]}"><span style="width:${matched ? 100 : 8}%"></span></div></div>`;
  }).join("");
}
function timeline() {
  const ready = readySkills();
  const items = [
    { title: "Set your direction", description: `Your goal: ${profile.role}`, status: "Complete", cls: "", icon: "check" },
    { title: ready.length ? `Build your ${ready[0]} skills` : "Put your skills into practice", description: ready.length ? "Your prerequisites are in place. This skill is ready to start." : "Apply what you know to a hands-on project.", status: "Up next", cls: "current", icon: "sparkle" },
    { title: "Bring it all together", description: "Create a portfolio project and prepare to apply.", status: "Coming up", cls: "future", icon: "route" }
  ];
  return items.map(item => `<div class="timeline-row"><span class="timeline-icon ${item.cls}">${icon(item.icon)}</span><div class="timeline-copy"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.description)}</small></div><span class="timeline-state ${item.cls}">${item.status}</span></div>`).join("");
}
function overview() {
  const firstName = escapeHtml(profile.name.trim().split(/\s+/)[0]);
  return `${pageHeading("YOUR NEXT CHAPTER STARTS HERE", `Good to see you, ${firstName} <span class="wave">✦</span>`, "A little progress every day goes a long way.", `<div class="date-label">${new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date())}</div>`)}
    <div class="dashboard-grid">
      <section class="hero"><div class="hero-content"><div class="hero-kicker"><span>✳</span> YOUR FUTURE IS YOURS TO SHAPE</div><h2>Big dreams.<br>Small steps. Let's go.</h2><p>Turn your career goals into a clear, actionable path made just for you.</p><button class="button button-light" data-go="roadmap">Explore my roadmap <span>→</span></button></div><div class="hero-art" aria-hidden="true"><div class="orbit"></div><span class="orbit-dot"></span><span class="art-star">✳</span><div class="art-card"></div><span class="art-small">✦</span></div></section>
      <section class="card snapshot"><div class="card-top"><div><h2 class="card-title">Your career snapshot</h2><p class="card-subtitle">A little look at your progress</p></div><button class="more-button" data-open-profile aria-label="Edit profile">···</button></div><div class="snapshot-body"><div class="ring" style="--percent:${score()}"><div class="ring-inner"><strong>${score()}%</strong><small>skills matched</small></div></div><div class="snapshot-stats"><div class="stat-line"><span class="stat-dot"></span><div><strong>${matchedSkills().length} of ${roleData().skills.length}</strong><small>Target skills added</small></div></div><div class="stat-line"><span class="stat-dot mint"></span><div><strong>${missingSkills().length} to explore</strong><small>Skills in your roadmap</small></div></div></div></div></section>
    </div>
    <div class="section-heading"><div><h2>Let's keep you moving</h2><p>Your next steps, all in one place.</p></div><button class="text-link" data-go="roadmap">View roadmap <span>→</span></button></div>
    <div class="lower-grid"><section class="card roadmap-card"><div class="roadmap-intro"><span class="square-icon">${icon("route")}</span><div><strong>Your path to ${escapeHtml(profile.role)}</strong><small>A simple plan, built around your goal</small></div><span class="tag">YOUR ROADMAP</span></div><div class="timeline">${timeline()}</div></section>
    <section class="card skill-card"><div class="card-top"><div><h2 class="card-title">Your skill profile</h2><p class="card-subtitle">A quick look at your target skills</p></div><span style="color:#b1a7ec">✳</span></div><div class="skill-list">${skillBars()}</div><div class="skill-footer"><span>Based on your profile</span><button class="text-link" data-go="skills">See all skills →</button></div></section></div>
    <div class="section-heading quick-section"><div><h2>A little help along the way</h2><p>Tools to help you show up with confidence.</p></div></div>
    <div class="quick-grid"><button class="quick-card" data-go="jobs"><span class="square-icon">${icon("briefcase")}</span><span><strong>Explore roles</strong><small>Find opportunities for your path</small></span><span class="arrow">↗</span></button><button class="quick-card" data-go="interview"><span class="square-icon">${icon("chat")}</span><span><strong>Practice an interview</strong><small>Get comfortable telling your story</small></span><span class="arrow">↗</span></button><button class="quick-card" data-go="resume"><span class="square-icon">${icon("file")}</span><span><strong>Polish your resume</strong><small>Make your experience stand out</small></span><span class="arrow">↗</span></button></div>`;
}
function detailHero(iconName, title, description) { return `<div class="detail-hero"><span class="square-icon">${icon(iconName)}</span><div><h2>${title}</h2><p>${description}</p></div></div>`; }
function roadmap() {
  const ordered = orderedSkills();
  const projectReady = missingSkills().length === 0;
  const projectDone = projectReady && profile.completedProjects?.[profile.role] === true;
  const cards = ordered.map((skill, i) => {
    const done = hasSkill(skill), unmet = unmetPrerequisites(skill);
    const state = done ? "Complete" : unmet.length ? "Locked" : "Ready to learn";
    const requirements = roleGraph()[skill];
    return `<article class="card learning-node ${done ? "node-done" : unmet.length ? "node-locked" : "node-ready"}"><div class="node-top"><span class="node-index">${String(i + 1).padStart(2, "0")}</span><span class="node-status">${state}</span></div><h3>${escapeHtml(skill)}</h3><p>${requirements.length ? `Builds on: ${requirements.map(escapeHtml).join(", ")}` : "No prerequisites — start here."}</p>${done ? '<span class="node-complete">✓ Added to your skills</span>' : unmet.length ? `<span class="node-wait">Complete ${unmet.map(escapeHtml).join(" + ")} first</span>` : `<button class="button button-primary node-action" data-complete-skill="${escapeHtml(skill)}">Mark as learned ✓</button>`}</article>`;
  }).join("");
  return `<div class="detail-page">${pageHeading("YOUR PERSONAL LEARNING GRAPH", "Your career roadmap", "Build foundations first. Unlock the next step as you learn.", `<div class="role-picker"><label for="roadmap-role">YOUR ROLE</label><select id="roadmap-role">${roleOptions()}</select></div>`)}<section class="card role-discovery"><div><span class="eyebrow">DISCOVER YOUR DIRECTION</span><h2>Tell us what you want to become.</h2><p>Describe your career goal and AI will identify a role and create its skill pathway.</p></div><form id="role-query-form"><label for="role-query">Your career goal</label><div class="role-query-row"><input id="role-query" required minlength="5" maxlength="1000" placeholder="e.g. I want to design and build sustainable buildings"><button class="button button-primary" type="submit">✳ Find my role</button></div><small>Your goal will be sent to Google Gemini when you continue. Avoid sensitive information.</small><p class="role-query-status" id="role-query-status" role="status"></p></form></section><div class="roadmap-banner"><div><span class="eyebrow">YOUR DESTINATION</span><h2>${escapeHtml(profile.role)}</h2><p>${matchedSkills().length} of ${ordered.length} target skills completed · ${readySkills().length} ready to learn</p><div class="roadmap-progress"><span style="width:${score()}%"></span></div></div><span class="roadmap-orb">✳</span></div><div class="section-heading"><div><h2>Your skill pathway</h2><p>Each skill unlocks when its prerequisites are complete. ${Object.hasOwn(roles, profile.role) ? "" : "AI-generated paths may contain errors; review before following."}</p></div><span class="path-badge">✦ DEPENDENCY-AWARE</span></div><div class="learning-grid">${cards}</div><section class="project-card"><div><span class="eyebrow">PUT IT INTO PRACTICE</span><h2>${escapeHtml(roleData().projects[0])}</h2><p>${projectReady ? "Your foundations are in place. Put your knowledge to work." : `Unlock this project after completing your ${missingSkills().length} remaining target skill${missingSkills().length === 1 ? "" : "s"}.`}</p></div>${projectDone ? '<span class="project-done">✓ Project completed</span>' : projectReady ? '<button class="button button-light" data-complete-project>Mark project complete ✓</button>' : '<span class="project-locked">🔒 Locked for now</span>'}</section><section class="card ai-panel"><div><span class="eyebrow">GEMINI CAREER COACH</span><h2>Make your next move count.</h2><p>Turn this pathway into a personalized four-week learning plan.</p><small>Your role, skills, and roadmap will be sent to Google only when you choose to continue.</small></div><button class="button button-primary" data-ai="roadmap">✳ Generate my plan</button><div class="ai-result" id="roadmap-ai-result" aria-live="polite"></div></section></div>`;
}
function skills() {
  const heading = pageHeading("TURN GAPS INTO GROWTH", "Your skill analysis", "Know where you stand. See exactly what to learn next.", `<div class="role-picker"><label for="analysis-role">YOUR ROLE</label><select id="analysis-role">${roleOptions()}</select></div>`);
  const plan = currentPlan();
  if (!plan) {
    return `<div class="detail-page skill-analysis">${heading}<section class="card analysis-empty"><span class="square-icon">${icon("chart")}</span><span class="eyebrow">START WITH YOUR DIRECTION</span><h2>Your gaps deserve a personalized plan.</h2><p>Generate a roadmap for ${escapeHtml(profile.role)} first. Your analysis will use that same skill pathway, so your gaps and weekly milestones stay in sync.</p><button class="button button-primary" data-go="roadmap">Generate my roadmap →</button></section><section class="card detail-card"><span class="step-number">YOUR SELF-REPORTED SKILLS</span><h3>Your starting toolkit</h3><div class="chips">${profile.skills.length ? profile.skills.map(skill => `<span class="chip">${escapeHtml(skill)}</span>`).join("") : '<p class="empty-note">Add skills you already know to personalize your future plan.</p>'}</div><button class="text-link analysis-edit" data-open-profile>Update my skills →</button></section></div>`;
  }
  const graph = roleGraph(), ready = readySkills(), matched = matchedSkills(), missing = missingSkills();
  function dependentCount(skill) {
    const found = new Set([skill]);
    let previous;
    do {
      previous = found.size;
      Object.entries(graph).forEach(([name, requirements]) => {
        if (!hasSkill(name) && requirements.some(required => found.has(required))) found.add(name);
      });
    } while (found.size !== previous);
    return found.size - 1;
  }
  const priorities = ready.map(skill => ({ skill, count: dependentCount(skill) })).sort((a, b) => b.count - a.count);
  const ordered = orderedSkills();
  const cards = [...priorities.map(item => item.skill), ...ordered.filter(skill => !hasSkill(skill) && !ready.includes(skill)), ...ordered.filter(hasSkill)].map(skill => {
    const done = hasSkill(skill), unmet = unmetPrerequisites(skill);
    const state = done ? "added" : unmet.length ? "blocked" : "ready";
    const week = plan.weeks.findIndex(item => item.skills.includes(skill)) + 1;
    const downstream = dependentCount(skill);
    return `<article class="card analysis-skill analysis-${state}" data-analysis-skill="${escapeHtml(skill.toLowerCase())}" data-analysis-state="${state}"><div class="node-top"><span class="analysis-week">WEEK ${week}</span><span class="node-status">${done ? "✓ Added" : unmet.length ? "Prerequisites needed" : "Ready to learn"}</span></div><h3>${escapeHtml(skill)}</h3><p>${done ? "In your self-reported toolkit. Keep applying it in real projects." : unmet.length ? `Learn ${unmet.map(escapeHtml).join(" + ")} first.` : "Your prerequisites are in place. You can start here."}</p>${!done && downstream ? `<small>Supports ${downstream} dependent skill${downstream === 1 ? "" : "s"} in your pathway</small>` : ""}<div class="analysis-skill-footer">${done ? '<span class="node-complete">Part of your foundation</span>' : unmet.length ? '<button class="text-link" data-go="roadmap">View prerequisites →</button>' : `<button class="button button-primary" data-complete-skill="${escapeHtml(skill)}">Mark as learned ✓</button>`}</div></article>`;
  }).join("");
  return `<div class="detail-page skill-analysis">${heading}<section class="analysis-summary"><div class="ring" style="--percent:${score()}" role="img" aria-label="${score()} percent of pathway skills added"><div class="ring-inner"><strong>${score()}%</strong><small>skill coverage</small></div></div><div class="analysis-summary-copy"><span class="eyebrow">YOUR PATHWAY SNAPSHOT</span><h2>${matched.length} of ${roleData().skills.length} skills in your toolkit</h2><p>Compared with your saved ${escapeHtml(profile.role)} roadmap. Self-reported coverage, not a proficiency test or job-readiness score.</p><button class="text-link" data-open-profile>Update my skills →</button></div></section><div class="analysis-stats"><div class="card"><span class="stat-dot mint"></span><strong>${matched.length}</strong><span>Already added</span></div><div class="card"><span class="stat-dot"></span><strong>${ready.length}</strong><span>Ready to learn</span></div><div class="card"><span class="stat-dot analysis-dot-blocked"></span><strong>${missing.length - ready.length}</strong><span>Need prerequisites</span></div></div><section class="card analysis-next"><span class="square-icon">${icon(missing.length ? "route" : "check")}</span><div><span class="eyebrow">${missing.length ? "YOUR NEXT BEST STEP" : "FOUNDATIONS IN PLACE"}</span><h2>${priorities.length ? `Start with ${escapeHtml(priorities[0].skill)}` : missing.length ? "Review your prerequisite chain" : "Put your skills into practice"}</h2><p>${priorities.length ? "Ready skills are prioritized by how many unlearned skills depend on them. Build the foundations that help you move forward." : missing.length ? "Open your roadmap to review the remaining dependencies." : "You've added every pathway skill. Build your roadmap project to demonstrate what you know."}</p></div><button class="button button-primary" data-go="roadmap">View roadmap →</button></section><div class="section-heading"><div><h2>Your skill gap explorer</h2><p>Ready skills first, then prerequisites and strengths. Week labels match your saved plan.</p></div></div><div class="analysis-controls"><div><label for="analysis-search">Find a skill</label><input id="analysis-search" type="search" placeholder="Search your pathway…" maxlength="100"></div><div><label for="analysis-filter">Show skills</label><select id="analysis-filter"><option value="all">All skills</option><option value="ready">Ready to learn</option><option value="blocked">Need prerequisites</option><option value="added">Already added</option></select></div></div><p id="analysis-results" class="analysis-results" role="status">${roleData().skills.length} skills shown</p><div class="analysis-grid">${cards}</div><p id="analysis-no-results" class="card empty-note" hidden>No skills match. Try another search or filter.</p></div>`;
}
function filterAnalysisSkills() {
  const search = document.getElementById("analysis-search").value.trim().toLowerCase();
  const state = document.getElementById("analysis-filter").value;
  let count = 0;
  document.querySelectorAll("[data-analysis-skill]").forEach(card => {
    card.hidden = !card.dataset.analysisSkill.includes(search) || (state !== "all" && card.dataset.analysisState !== state);
    if (!card.hidden) count++;
  });
  document.getElementById("analysis-results").textContent = `${count} skill${count === 1 ? "" : "s"} shown`;
  document.getElementById("analysis-no-results").hidden = count !== 0;
}
function jobs() {
  const data = roleData(), plan = currentPlan();
  const matched = plan ? matchedSkills() : [], missing = plan ? missingSkills() : [];
  const cards = data.jobs.map((job, index) => `<article class="card job-card" data-job-title="${escapeHtml(job)}"><div class="job-card-top"><span class="square-icon">${icon("briefcase")}</span><span class="job-source">SUGGESTED TITLE</span></div><span class="eyebrow">EXPLORE ${String(index + 1).padStart(2, "0")}</span><h3>${escapeHtml(job)}</h3><p>${escapeHtml(data.intro)}</p><div class="job-context">Aligned with your ${escapeHtml(profile.role)} career direction. Check each listing for its actual requirements.</div><a class="button button-primary" data-job-search href="${escapeHtml(jobSearchUrl(job, "", "linkedin"))}" target="_blank" rel="noopener noreferrer" aria-label="Search LinkedIn for ${escapeHtml(job)} (opens in a new tab)">Search LinkedIn ↗</a></article>`).join("");
  return `<div class="detail-page job-matches">${pageHeading("FIND YOUR NEXT CHAPTER", "Your job matches", "Explore career directions, then find real opportunities.", `<div class="role-picker"><label for="jobs-role">YOUR ROLE</label><select id="jobs-role">${roleOptions()}</select></div>`)}<section class="job-hero"><div><span class="eyebrow">${plan ? "BASED ON YOUR SAVED ROADMAP" : "BASED ON YOUR CAREER DIRECTION"}</span><h2>Your next move as a<br>${escapeHtml(profile.role)}.</h2><p>Suggested role titles, not live vacancies. No employer-specific match scores, salaries, or hiring guarantees.</p><button class="button button-light" data-go="${plan ? "skills" : "roadmap"}">${plan ? "Explore my skill gaps" : "Personalize my roadmap"} →</button></div><div class="job-hero-stat"><strong>${plan ? `${score()}%` : data.jobs.length}</strong><span>${plan ? "pathway skill coverage" : "titles to explore"}</span><small>${plan ? `${matched.length} of ${data.skills.length} skills self-reported · not a job-match score` : "Generate a plan to see your skill coverage"}</small></div></section><section class="card job-search-panel"><div class="card-top"><div><h2 class="card-title">Make your search your own</h2><p class="card-subtitle">Filter suggested titles here. Location and job board update the external search links.</p></div>${icon("briefcase")}</div><div class="job-search-controls"><div><label for="job-title-search">Filter role titles</label><input id="job-title-search" type="search" placeholder="e.g. junior, designer…" maxlength="100"></div><div><label for="job-location">Location (optional)</label><input id="job-location" placeholder="e.g. Bengaluru, India" maxlength="150" aria-describedby="job-search-privacy"></div><div><label for="job-board">Job board</label><select id="job-board"><option value="linkedin">LinkedIn</option><option value="indeed">Indeed</option></select></div></div><p id="job-search-privacy" class="job-note">Search links open in a new tab. Your chosen title and location are sent to the job board only when you open a link. Search preferences are not saved.</p></section><div class="job-layout"><section><div class="section-heading"><div><h2>Roles worth exploring</h2><p id="job-results" role="status">${data.jobs.length} suggested title${data.jobs.length === 1 ? "" : "s"} shown</p></div></div><div class="job-grid">${cards}</div><div class="card job-empty" id="job-no-results" hidden><h3>No titles match your search.</h3><p>Try a broader keyword or switch your target role above.</p><button class="text-link" data-clear-job-search>Clear title filter →</button></div></section><aside class="card job-toolkit" aria-label="Your application toolkit"><span class="eyebrow">BRIDGE THE GAP</span><h2>Your application toolkit</h2>${plan ? `<p>These skills come from your saved pathway, not individual job descriptions.</p><h3>Your strengths · ${matched.length}</h3><div class="chips">${matched.length ? matched.map(skill => `<span class="chip">${escapeHtml(skill)}</span>`).join("") : '<span class="empty-note">Add skills you already know in your profile.</span>'}</div><h3>Build next · ${missing.length}</h3><div class="chips">${missing.length ? missing.map(skill => `<span class="chip missing">${escapeHtml(skill)}</span>`).join("") : '<span class="empty-note">All pathway skills added. Demonstrate them with a project.</span>'}</div><button class="text-link" data-go="skills">See prioritized skill gaps →</button>` : '<p>Generate your roadmap to connect these career directions with your strengths and skill gaps.</p><button class="text-link" data-go="roadmap">Generate my plan →</button>'}<div class="job-prep"><h3>Before you apply</h3><p>Read the listing, tailor your resume, and practice explaining your projects.</p><button class="button button-ghost" data-go="resume">${icon("file")} Polish my resume</button><button class="button button-ghost" data-go="interview">${icon("chat")} Practice an interview</button></div></aside></div></div>`;
}
function jobSearchUrl(title, location, board) {
  const indeed = board === "indeed";
  const url = new URL(indeed ? "https://www.indeed.com/jobs" : "https://www.linkedin.com/jobs/search/");
  url.searchParams.set(indeed ? "q" : "keywords", title);
  if (location) url.searchParams.set(indeed ? "l" : "location", location);
  return url.href;
}
function updateJobSearch() {
  const query = document.getElementById("job-title-search").value.trim().toLowerCase();
  const location = document.getElementById("job-location").value.trim();
  const board = document.getElementById("job-board").value;
  const boardName = board === "indeed" ? "Indeed" : "LinkedIn";
  let count = 0;
  document.querySelectorAll("[data-job-title]").forEach(card => {
    card.hidden = !card.dataset.jobTitle.toLowerCase().includes(query);
    if (!card.hidden) count++;
    const link = card.querySelector("[data-job-search]");
    link.href = jobSearchUrl(card.dataset.jobTitle, location, board);
    link.textContent = `Search ${boardName} ↗`;
    link.setAttribute("aria-label", `Search ${boardName} for ${card.dataset.jobTitle} (opens in a new tab)`);
  });
  document.getElementById("job-results").textContent = `${count} suggested title${count === 1 ? "" : "s"} shown`;
  document.getElementById("job-no-results").hidden = count !== 0;
}
function interview() {
  const questions = roleData().questions;
  const question = questions[questionIndex], answer = interviewDraft(question);
  const drafted = questions.filter(item => interviewDraft(item).trim()).length;
  const navigation = questions.map((item, index) => `<button class="interview-question-link ${index === questionIndex ? "question-active" : ""} ${interviewDraft(item).trim() ? "question-drafted" : ""}" data-interview-question="${index}" ${index === questionIndex ? 'aria-current="step"' : ""}><span class="interview-question-number">${String(index + 1).padStart(2, "0")}</span><span><strong>${escapeHtml(item)}</strong><small data-draft-state>${interviewDraft(item).trim() ? "Draft started" : "Not started"}</small></span></button>`).join("");
  const guide = [["S", "Situation", "Set the scene. What problem or context mattered?"], ["T", "Task", "Explain your responsibility and what success meant."], ["A", "Action", "Describe what you did, why, and the trade-offs."], ["R", "Result", "Share the outcome and what you learned. Use real evidence."]];
  return `<div class="detail-page interview-prep">${pageHeading("SHOW UP WITH CONFIDENCE", "Your interview practice", "A focused space to practice, reflect, and try again.", `<div class="role-picker"><label for="interview-role">YOUR ROLE</label><select id="interview-role">${roleOptions()}</select></div>`)}<section class="interview-banner"><span class="square-icon">${icon("chat")}</span><div><span class="eyebrow">YOUR PERSONAL PRACTICE ROOM</span><h2>Good answers start with your real story.</h2><p>Practice questions for ${escapeHtml(profile.role)}. ${currentPlan() ? "From your saved roadmap." : "Based on your career direction."} No pass/fail scores—just space to improve.</p></div><div class="interview-session-stat"><strong id="interview-draft-count">${drafted} / ${questions.length}</strong><small>answers started</small></div></section><div class="interview-layout"><aside class="card interview-bank" aria-label="Practice questions"><span class="eyebrow">YOUR QUESTION SET</span><h2>Pick your next challenge</h2><nav aria-label="Interview question navigation">${navigation}</nav><p>Drafts stay in this browser tab while you navigate. Refreshing or signing out clears them.</p></aside><div class="interview-main"><section class="card interview-answer-card"><div class="interview-answer-head"><span class="step-number">QUESTION <span id="question-number">${questionIndex + 1}</span> OF ${questions.length}</span><span class="path-badge">PRACTICE, NOT A TEST</span></div><h2 class="interview-question" id="interview-question" tabindex="-1">${escapeHtml(question)}</h2><p class="interview-answer-tip">Choose a real example. Explain your thinking, your contribution, and the outcome.</p><label for="interview-answer">Your answer</label><textarea id="interview-answer" maxlength="10000" aria-describedby="interview-answer-help interview-answer-count" placeholder="In a recent project, the challenge was…&#10;My responsibility was…&#10;I decided to… because…&#10;The outcome was… and I learned…">${escapeHtml(answer)}</textarea><div class="interview-answer-meta"><span id="interview-answer-help">Aim for a focused 1–2 minute spoken answer.</span><span id="interview-answer-count">${interviewWordCount(answer)} words · ${answer.length} / 10000 characters</span></div><div class="action-row"><button class="button button-primary" data-ai="interview">✳ Get AI feedback</button><button class="button button-ghost" id="interview-feedback">Run reflection checklist</button></div><p class="privacy-note">The checklist stays local. AI feedback sends your role, skills, question, and answer to Google after confirmation. Remove sensitive details first.</p><div class="interview-question-actions"><button class="text-link" id="previous-question" ${questionIndex === 0 ? "disabled" : ""}>← Previous question</button><button class="text-link" id="next-question">${questionIndex === questions.length - 1 ? "Back to first question" : "Next question"} →</button></div></section><section class="card interview-coaching"><span class="eyebrow">REFLECT & REFINE</span><h2>Your coaching notes</h2><p>Use the local checklist for prompts or request personalized Gemini feedback. Editing your answer clears outdated notes.</p><div id="interview-result" aria-live="polite"></div><div class="ai-result" id="interview-ai-result" aria-live="polite"></div></section><section class="card interview-star"><div class="card-top"><div><span class="eyebrow">A SIMPLE STRUCTURE</span><h2>Tell it with STAR</h2></div>${icon("sparkle")}</div><p>A useful guide for experience-based questions. For technical questions, explain your approach, alternatives, and checks instead.</p><div class="interview-star-grid">${guide.map(([letter, title, prompt]) => `<div><span>${letter}</span><h3>${title}</h3><p>${prompt}</p></div>`).join("")}</div></section></div></div></div>`;
}
function interviewDraft(question) { return interviewDrafts.get(JSON.stringify([profile.role, question])) || ""; }
function interviewWordCount(answer) { return answer.trim() ? answer.trim().split(/\s+/).length : 0; }
function updateInterviewAnswer() {
  const answer = document.getElementById("interview-answer").value;
  const questions = roleData().questions;
  interviewDrafts.set(JSON.stringify([profile.role, questions[questionIndex]]), answer);
  document.getElementById("interview-answer-count").textContent = `${interviewWordCount(answer)} words · ${answer.length} / 10000 characters`;
  document.getElementById("interview-draft-count").textContent = `${questions.filter(question => interviewDraft(question).trim()).length} / ${questions.length}`;
  document.querySelectorAll("[data-interview-question]").forEach(button => {
    const drafted = Boolean(interviewDraft(questions[Number(button.dataset.interviewQuestion)]).trim());
    button.classList.toggle("question-drafted", drafted);
    button.querySelector("[data-draft-state]").textContent = drafted ? "Draft started" : "Not started";
  });
  document.getElementById("interview-result").innerHTML = "";
  const result = document.getElementById("interview-ai-result");
  result.textContent = "";
  delete result.dataset.requestId;
}
function resume() {
  return `<div class="detail-page resume-studio">${pageHeading("MAKE YOUR EXPERIENCE COUNT", "Your resume studio", "Turn your real experience into a clearer, stronger story.", `<div class="role-picker"><label for="resume-role">YOUR ROLE</label><select id="resume-role">${roleOptions()}</select></div>`)}<section class="resume-banner"><div><span class="eyebrow">YOUR EXPERIENCE. YOUR NEXT CHAPTER.</span><h2>Make every line earn its place.</h2><p>Tailor your resume for ${escapeHtml(profile.role)} with local keyword checks and optional AI coaching. No invented qualifications or pretend ATS scores.</p></div><span class="resume-banner-icon" aria-hidden="true">${icon("file")}</span></section><div class="resume-layout"><div class="resume-main"><section class="card resume-editor"><div class="card-top"><div><span class="eyebrow">YOUR WORKING DRAFT</span><h2>Start with what you've done.</h2></div><span class="path-badge">PRIVATE UNTIL YOU SHARE</span></div><p>Paste plain text and remove contact details or sensitive information before requesting AI review. This studio does not import PDFs or assess resume layout.</p><label for="resume-text">Resume text</label><textarea id="resume-text" maxlength="12000" aria-describedby="resume-draft-help resume-count" placeholder="SUMMARY&#10;Your experience and career direction…&#10;&#10;PROJECTS / EXPERIENCE&#10;Built [what] using [skills] to solve [problem].&#10;Explain your contribution and real outcome.&#10;&#10;SKILLS&#10;Only skills you can demonstrate.&#10;&#10;EDUCATION&#10;Relevant study or training.">${escapeHtml(resumeDraft)}</textarea><div class="resume-editor-meta"><span id="resume-draft-help">Draft stays in this tab's memory. Refresh or sign out to clear it.</span><span id="resume-count">${interviewWordCount(resumeDraft)} words · ${resumeDraft.length} / 12000 characters</span></div><div class="action-row"><button class="button button-primary" data-ai="resume">✳ Get AI review</button><button class="button button-ghost" id="review-resume">Run local checklist</button><button class="button button-ghost" id="print-resume">${icon("file")} Print / Save as PDF</button></div><p class="privacy-note">PDF export opens a clean A4 print layout. Choose Save as PDF and turn off browser headers and footers. If no dialog opens in VS Code, use Chrome or Edge.</p><p class="privacy-note">Local checks and PDF export stay in your browser. AI review sends your role, self-reported skills, and resume text to Google after confirmation.</p><p id="resume-action-status" role="status"></p></section><section class="card resume-review"><span class="eyebrow">REFINE BEFORE YOU APPLY</span><h2>Your review workspace</h2><p>Run the checklist for quick, explainable checks or ask Gemini for strengths, improvements, and evidence-based suggestions. Editing your draft clears outdated notes.</p><div id="resume-result" aria-live="polite"></div><div class="ai-result" id="resume-ai-result" aria-live="polite"></div></section></div><aside class="resume-side" aria-label="Resume guidance"><section class="card resume-keywords"><span class="eyebrow">ROLE KEYWORD LENS</span><h2>Connect your skills to your story.</h2><p>${currentPlan() ? "Keywords from your saved pathway." : "Suggested keywords for your career direction."} Text mentions aren't proof of proficiency or a match to an employer's job description.</p><div id="resume-keyword-insights">${renderResumeInsights(resumeDraft)}</div><button class="text-link" data-go="skills">Explore my skill gaps →</button></section><section class="card resume-writing"><span class="eyebrow">WRITE WITH INTENTION</span><h2>A stronger bullet</h2><div class="resume-bullet-formula"><strong>Action + contribution + evidence</strong><p>What did you do? How did you do it? What changed?</p></div><ul><li>Start with a specific action, such as built, analyzed, or designed.</li><li>Show your own contribution and relevant tools.</li><li>Use real outcomes. Qualitative evidence is useful too.</li><li>Check each job description and tailor honestly.</li></ul><button class="text-link" data-go="jobs">Explore roles to apply for →</button></section></aside></div></div>`;
}
function clearResumePrint() {
  document.getElementById("resume-print-document")?.remove();
  document.body.classList.remove("resume-printing");
}
function resumeKeywordMatch(text, skill) {
  const normalized = text.replace(/\s+/g, " ");
  const keyword = skill.trim().replace(/\s+/g, " ").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}_+#])${keyword}(?=$|[^\\p{L}\\p{N}_+#])`, "iu").test(normalized);
}
function renderResumeInsights(text) {
  if (!text.trim()) return '<p class="empty-note">Add your resume to see role keywords mentioned and not yet mentioned.</p>';
  const found = roleData().skills.filter(skill => resumeKeywordMatch(text, skill));
  const missing = roleData().skills.filter(skill => !resumeKeywordMatch(text, skill));
  return `<div class="resume-keyword-count"><strong>${found.length} / ${roleData().skills.length}</strong><span>role keywords mentioned</span></div><h3>Mentioned in your text</h3><div class="chips">${found.length ? found.map(skill => `<span class="chip">${escapeHtml(skill)}</span>`).join("") : '<span class="empty-note">No suggested role keywords found.</span>'}</div><h3>Not yet mentioned</h3><div class="chips">${missing.length ? missing.map(skill => `<span class="chip missing">${escapeHtml(skill)}</span>`).join("") : '<span class="empty-note">All suggested keywords appear. Focus on evidence, not repetition.</span>'}</div><p class="resume-keyword-note">Add a keyword only if it accurately reflects your experience. Matches ignore case and do not match inside longer words.</p>`;
}
function updateResumeDraft() {
  clearResumePrint();
  resumeDraft = document.getElementById("resume-text").value;
  document.getElementById("resume-count").textContent = `${interviewWordCount(resumeDraft)} words · ${resumeDraft.length} / 12000 characters`;
  document.getElementById("resume-keyword-insights").innerHTML = renderResumeInsights(resumeDraft);
  document.getElementById("resume-result").innerHTML = "";
  document.getElementById("resume-action-status").textContent = "";
  const result = document.getElementById("resume-ai-result");
  result.textContent = "";
  delete result.dataset.requestId;
}
const pages = { overview, roadmap, skills, jobs, interview, resume };
function currentPage() { const page = location.hash.slice(1); return pages[page] ? page : "overview"; }
function render() {
  if (!profile) return;
  clearResumePrint();
  const page = currentPage();
  document.getElementById("main-content").innerHTML = pages[page]();
  if (page === "roadmap") {
    const plan = currentPlan();
    const grid = document.querySelector(".learning-grid");
    grid.hidden = !plan;
    grid.previousElementSibling.hidden = !plan;
    document.querySelector(".project-card").hidden = !plan;
    const result = document.getElementById("roadmap-ai-result");
    if (plan) result.innerHTML = renderRoadmapPlan(plan);
    else result.textContent = "Generate your plan to reveal its matching skill pathway and milestones.";
    document.querySelector(".ai-panel p").textContent = "Generate your skill pathway and four-week flow together.";
  }
  document.getElementById("breadcrumb-current").textContent = pageTitles[page];
  document.querySelectorAll(".nav a").forEach(link => {
    const active = link.dataset.page === page;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  });
  document.getElementById("sidebar-name").textContent = profile.name;
  document.getElementById("top-name").textContent = profile.name;
  document.querySelectorAll(".avatar").forEach(avatar => { avatar.textContent = profile.name.trim().charAt(0).toUpperCase(); });
  document.title = `${pageTitles[page]} — Pathwise`;
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("menu-button").setAttribute("aria-expanded", "false");
}
function openProfile() {
  document.getElementById("profile-name").value = profile.name;
  document.getElementById("profile-role").innerHTML = roleOptions();
  document.getElementById("profile-role").value = profile.role;
  document.getElementById("profile-skills").value = profile.skills.join(", ");
  document.getElementById("profile-dialog").showModal();
}
function displayFeedback(target, title, items) {
  target.innerHTML = `<div class="feedback"><h3>${escapeHtml(title)}</h3><ul>${items.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul></div>`;
}
function renderCoachFeedback(target, text) {
  target.replaceChildren();
  target.classList.add("coach-feedback");
  let lists = [], paragraph = null;
  function appendInline(element, value) {
    const pattern = /\*\*(.+?)\*\*|__(.+?)__|\*([^*\n]+)\*|_([^_\n]+)_/g;
    let position = 0, match;
    while ((match = pattern.exec(value))) {
      element.append(document.createTextNode(value.slice(position, match.index)));
      const emphasis = document.createElement(match[1] || match[2] ? "strong" : "em");
      emphasis.textContent = match[1] || match[2] || match[3] || match[4];
      element.append(emphasis);
      position = pattern.lastIndex;
    }
    element.append(document.createTextNode(value.slice(position)));
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) { paragraph = null; lists = []; continue; }
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) {
      paragraph = null;
      lists = [];
      const element = document.createElement("h3");
      appendInline(element, heading[1]);
      target.append(element);
      continue;
    }
    const item = line.match(/^([ \t]*)([-*+]|\d+[.)])\s+(.+)$/);
    if (item) {
      paragraph = null;
      const indent = item[1].replace(/\t/g, "    ").length;
      const tag = /^\d/.test(item[2]) ? "ol" : "ul";
      while (lists.length && lists[lists.length - 1].indent > indent) lists.pop();
      if (lists.length && lists[lists.length - 1].indent === indent && lists[lists.length - 1].tag !== tag) lists.pop();
      if (!lists.length || lists[lists.length - 1].indent < indent) {
        const list = document.createElement(tag);
        if (tag === "ol") list.start = parseInt(item[2], 10);
        const parentList = lists[lists.length - 1]?.element;
        (parentList?.lastElementChild || target).append(list);
        lists.push({ indent, tag, element: list });
      }
      const element = document.createElement("li");
      appendInline(element, item[3]);
      lists[lists.length - 1].element.append(element);
      continue;
    }
    lists = [];
    if (!paragraph) {
      paragraph = document.createElement("p");
      target.append(paragraph);
    } else {
      paragraph.append(document.createElement("br"));
    }
    appendInline(paragraph, line.trim());
  }
}
function renderRoadmapPlan(plan) {
  const weeks = plan.weeks.map((week, index) => `<li class="plan-step"><div class="plan-marker" aria-hidden="true">${String(index + 1).padStart(2, "0")}</div><article class="plan-card"><div class="plan-card-head"><span class="plan-week">WEEK ${index + 1}</span><span class="plan-badge">YOUR LEARNING PATH</span></div><h4>${escapeHtml(week.title)}</h4><p class="plan-focus">${escapeHtml(week.focus)}</p><span class="plan-label">PATHWAY SKILLS</span><div class="plan-topics">${week.skills.map(skill => `<span>${escapeHtml(skill)}</span>`).join("")}</div><div class="plan-deliverable"><span class="plan-deliverable-icon" aria-hidden="true">✦</span><div><span class="plan-label">YOUR MILESTONE</span><p>${escapeHtml(week.deliverable)}</p></div></div></article></li>`).join("");
  return `<div class="plan-flow"><div class="plan-intro"><div><span class="eyebrow">YOUR AI-GENERATED ROADMAP</span><h3>From where you are to where you want to be.</h3><p>${escapeHtml(plan.summary)}</p></div><span class="plan-duration">✳ &nbsp; 4 WEEKS</span></div><div class="plan-start"><span>✦</span> YOUR STARTING POINT</div><ol class="plan-timeline" aria-label="Four-week learning plan">${weeks}</ol><div class="plan-finish"><span>✓</span><div><strong>Ready for what's next</strong><small>Keep building, practicing, and sharing your work.</small></div></div><p class="plan-disclaimer">Generated by AI · Review recommendations before following them.</p></div>`;
}
async function requestCoach(button) {
  const task = button.dataset.ai;
  const result = document.getElementById(`${task}-ai-result`);
  let content = "";
  if (task === "roadmap") content = orderedSkills().map(skill => `${skill}: ${hasSkill(skill) ? "already known" : "to learn"}; prerequisites: ${roleGraph()[skill].join(", ") || "none"}`).join("\n");
  if (task === "resume") content = document.getElementById("resume-text").value.trim();
  if (task === "interview") {
    const answer = document.getElementById("interview-answer").value.trim();
    if (answer) content = `Question: ${roleData().questions[questionIndex]}\nAnswer: ${answer}`;
  }
  if (!content) { result.textContent = "Please add your text before requesting AI feedback."; return; }
  if (!confirm("Send your target role, skills, and the text or roadmap shown here to Google Gemini for feedback? Do not include sensitive information.")) return;
  const requestId = `${Date.now()}-${Math.random()}`;
  const startingProfile = profile;
  const version = sessionVersion;
  result.dataset.requestId = requestId;
  button.disabled = true;
  result.textContent = "✳ Thinking through your next steps...";
  try {
    if (location.protocol === "file:") throw new Error("Start the Pathwise server to use Gemini. See the setup instructions in README.");
    const response = await fetch("/api/coach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task, role: profile.role, skills: profile.skills, content }) });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "The request could not be completed. Check your input and try again.");
    if (result.isConnected && result.dataset.requestId === requestId) {
      if (task === "roadmap") {
        if (version !== sessionVersion || profile !== startingProfile) throw new Error("Your profile changed. Generate a new plan for your current profile.");
        const completedProjects = { ...profile.completedProjects };
        delete completedProjects[profile.role];
        if (!await saveProfile({ ...profile, completedProjects, roadmaps: { ...profile.roadmaps, [profile.role]: data.plan } })) throw new Error("Your plan could not be saved. Please try again.");
        render();
      }
      else renderCoachFeedback(result, data.text);
    }
  } catch (error) {
    if (result.isConnected && result.dataset.requestId === requestId) result.textContent = `Unable to get AI feedback: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}
document.getElementById("profile-form").addEventListener("submit", async event => {
  event.preventDefault();
  const name = document.getElementById("profile-name").value.trim();
  if (!name) { document.getElementById("profile-name").setCustomValidity("Please enter your name."); document.getElementById("profile-name").reportValidity(); return; }
  const nextProfile = { ...profile, name, role: document.getElementById("profile-role").value, skills: [...new Set(document.getElementById("profile-skills").value.split(",").map(skill => skill.trim()).filter(Boolean))] };
  if (!await saveProfile(nextProfile)) return;
  questionIndex = 0;
  document.getElementById("profile-dialog").close();
  render();
});
document.getElementById("profile-name").addEventListener("input", event => event.target.setCustomValidity(""));
document.addEventListener("click", async event => {
  const open = event.target.closest("[data-open-profile]");
  const close = event.target.closest(".close-dialog");
  const go = event.target.closest("[data-go]");
  const skillButton = event.target.closest("[data-complete-skill]");
  const projectButton = event.target.closest("[data-complete-project]");
  const aiButton = event.target.closest("[data-ai]");
  const authTab = event.target.closest("[data-auth-mode]");
  if (authTab) setAuthMode(authTab.dataset.authMode);
  if (open) openProfile();
  if (close) document.getElementById("profile-dialog").close();
  if (go) { if (location.hash === `#${go.dataset.go}`) render(); else location.hash = go.dataset.go; }
  if (event.target.closest("[data-clear-job-search]")) {
    document.getElementById("job-title-search").value = "";
    updateJobSearch();
    document.getElementById("job-title-search").focus();
  }
  if (skillButton) {
    const skill = skillButton.dataset.completeSkill;
    if (Object.hasOwn(roleGraph(), skill) && !hasSkill(skill) && !unmetPrerequisites(skill).length && await saveProfile({ ...profile, skills: [...profile.skills, skill] })) render();
  }
  if (projectButton && !missingSkills().length && await saveProfile({ ...profile, completedProjects: { ...profile.completedProjects, [profile.role]: true } })) render();
  if (aiButton) requestCoach(aiButton);
  if (event.target.closest("#menu-button")) {
    const isOpen = document.getElementById("sidebar").classList.toggle("open");
    document.getElementById("menu-button").setAttribute("aria-expanded", String(isOpen));
  }
  const questionButton = event.target.closest("[data-interview-question]");
  if (questionButton || event.target.closest("#next-question") || event.target.closest("#previous-question")) {
    const index = questionButton ? Number(questionButton.dataset.interviewQuestion) : event.target.closest("#previous-question") ? questionIndex - 1 : (questionIndex + 1) % roleData().questions.length;
    if (Number.isInteger(index) && index >= 0 && index < roleData().questions.length) {
      questionIndex = index;
      render();
      document.getElementById("interview-question").focus({ preventScroll: true });
    }
  }
  if (event.target.closest("#interview-feedback")) {
    const answer = document.getElementById("interview-answer").value.trim();
    const words = interviewWordCount(answer);
    const notes = answer ? [
      `${words} words in your draft. Read it aloud and check that it fits the time available.`,
      "Context and ownership: is the problem clear, and can the interviewer distinguish your contribution from the team's?",
      "Reasoning: explain why you chose your approach and which alternatives you considered.",
      /\d/.test(answer) ? "Numbers found: check that they are accurate and explain your impact." : "Evidence: add a real outcome, qualitative feedback, or a metric if you have one. Never invent numbers.",
      "Reflection: finish with what you learned or would do differently. These prompts do not assess answer quality."
    ] : ["Write an answer first. Choose a real example and use the STAR guide below to structure your story."];
    displayFeedback(document.getElementById("interview-result"), answer ? "Your local reflection checklist" : "Ready when you are", notes);
  }
  if (event.target.closest("#review-resume")) {
    const text = document.getElementById("resume-text").value.trim();
    if (!text) { displayFeedback(document.getElementById("resume-result"), "Add your resume first", ["Paste your resume text above to see your checklist."]); return; }
    const included = roleData().skills.filter(skill => resumeKeywordMatch(text, skill));
    const sections = ["Summary", "Experience", "Projects", "Skills", "Education"].filter(section => new RegExp(`^\\s*(?:work\\s+|professional\\s+)?${section}\\s*[:\\-]?\\s*$`, "im").test(text));
    const notes = [
      `${interviewWordCount(text)} words in your draft. Keep the content concise and relevant; length alone does not determine quality.`,
      included.length ? `Role keywords mentioned: ${included.join(", ")}. Back each up with accurate examples.` : "No suggested role keywords found. Add relevant terms only when they reflect your actual experience.",
      sections.length ? `Recognized standalone headings: ${sections.join(", ")}. Check that the content beneath each is relevant.` : "No standard standalone headings recognized. Consider clear headings such as Experience, Projects, Skills, and Education; custom headings may not be detected.",
      /\d/.test(text) ? "Numbers found, which may include dates. Check that your bullets also show real outcomes or impact." : "Show impact with genuine metrics or qualitative evidence. Never invent numbers.",
      "Use action-led bullets and tailor to the actual job description. This checklist does not assess formatting, ATS compatibility, or hiring likelihood."
    ];
    displayFeedback(document.getElementById("resume-result"), "Your resume checklist", notes);
  }
  if (event.target.closest("#print-resume")) {
    const text = document.getElementById("resume-text").value;
    const status = document.getElementById("resume-action-status");
    if (!text.trim()) { status.textContent = "Add resume text before saving as PDF."; return; }
    if (typeof window.print !== "function") { status.textContent = "Printing is unavailable in this browser. Open Pathwise in Chrome or Edge to save as PDF."; return; }
    clearResumePrint();
    const printDocument = document.createElement("section");
    printDocument.id = "resume-print-document";
    printDocument.className = "resume-print-document";
    const printText = document.createElement("div");
    printText.className = "resume-print-text";
    printText.textContent = text;
    printDocument.appendChild(printText);
    document.body.appendChild(printDocument);
    document.body.classList.add("resume-printing");
    status.textContent = "Print dialog requested. Choose Save as PDF and disable headers and footers. If no dialog opens, use Chrome or Edge.";
    window.print();
  }
});
window.addEventListener("hashchange", render);
window.addEventListener("afterprint", clearResumePrint);
document.addEventListener("change", async event => {
  if (event.target.id === "analysis-filter") { filterAnalysisSkills(); return; }
  if (event.target.id === "job-board") { updateJobSearch(); return; }
  if (!["roadmap-role", "analysis-role", "jobs-role", "interview-role", "resume-role"].includes(event.target.id)) return;
  const select = event.target;
  const nextRole = select.value;
  if (!availableRoles().includes(nextRole)) return;
  select.disabled = true;
  if (await saveProfile({ ...profile, role: nextRole })) {
    questionIndex = 0;
    render();
  } else {
    select.value = profile.role;
    select.disabled = false;
  }
});
document.addEventListener("input", event => {
  if (event.target.id === "analysis-search") filterAnalysisSkills();
  if (["job-title-search", "job-location"].includes(event.target.id)) updateJobSearch();
  if (event.target.id === "interview-answer") updateInterviewAnswer();
  if (event.target.id === "resume-text") updateResumeDraft();
});
document.addEventListener("submit", async event => {
  if (event.target.id !== "role-query-form") return;
  event.preventDefault();
  const form = event.target;
  const status = document.getElementById("role-query-status");
  const query = document.getElementById("role-query").value.trim();
  if (query.length < 5) { status.textContent = "Please describe your career goal in at least 5 characters."; return; }
  if (!confirm("Send your career goal to Google Gemini to identify a role and create a skill pathway? Do not include sensitive information.")) return;
  const button = form.querySelector("button");
  const version = sessionVersion;
  const startingProfile = profile;
  button.disabled = true;
  status.textContent = "Finding your role and mapping its prerequisites...";
  try {
    const detected = await api("/api/detect-role", { method: "POST", body: JSON.stringify({ query }) });
    if (!form.isConnected || version !== sessionVersion) return;
    if (profile !== startingProfile) { status.textContent = "Your profile changed while we were working. Please try again."; return; }
    const existing = availableRoles().find(role => role.toLowerCase() === detected.role.toLowerCase());
    const role = existing || detected.role;
    const paths = { ...(profile.rolePaths || {}) };
    if (!existing) {
      if (Object.keys(paths).length >= 20) { status.textContent = "You've reached the limit of 20 generated roles."; return; }
      paths[role] = detected.path;
    }
    if (await saveProfile({ ...profile, role, rolePaths: paths })) {
      questionIndex = 0;
      render();
      const newStatus = document.getElementById("role-query-status");
      if (newStatus) newStatus.textContent = `Your role is set to ${role}. Explore your pathway below.`;
    } else if (form.isConnected) {
      status.textContent = "The detected role could not be saved. Please try again.";
    }
  } catch (error) {
    if (form.isConnected && version === sessionVersion) status.textContent = `Couldn't find your role: ${error.message}`;
  } finally {
    button.disabled = false;
  }
});
document.getElementById("auth-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = document.getElementById("auth-submit");
  const error = document.getElementById("auth-error");
  const payload = { email: document.getElementById("auth-email").value, password: document.getElementById("auth-password").value };
  if (authMode === "register") payload.name = document.getElementById("auth-name").value;
  button.disabled = true;
  error.textContent = "";
  try {
    const result = await api(`/api/${authMode}`, { method: "POST", body: JSON.stringify(payload) });
    showWorkspace(result);
  } catch (problem) {
    error.textContent = problem.message;
  } finally {
    button.disabled = false;
  }
});
document.getElementById("sign-out").addEventListener("click", async event => {
  event.currentTarget.disabled = true;
  try {
    await api("/api/logout", { method: "POST" });
    showAuth();
  } catch (error) {
    if (error.status === 401) showAuth();
    else alert(`Could not sign out: ${error.message}`);
  } finally {
    document.getElementById("sign-out").disabled = false;
  }
});
async function restoreSession() {
  try {
    const data = await api("/api/me");
    showWorkspace(data);
  } catch (error) {
    showAuth();
    if (error.status !== 401) document.getElementById("auth-error").textContent = `Unable to reach the server: ${error.message}`;
  }
}
restoreSession();
