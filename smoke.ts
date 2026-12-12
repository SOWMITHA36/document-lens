import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = process.env.APP_URL || "http://127.0.0.1:3000";
let cookie = "";
async function call(route: string, status: number, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  if (cookie) headers.set("Cookie", cookie);
  const response = await fetch(base + "/api/" + route, { ...init, headers });
  const raw = await response.text();
  assert.equal(response.status, status, raw);
  if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie")!.split(";")[0];
  return JSON.parse(raw);
}
const json = (body: object) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const register = () => call("account/signup", 200, json({ email: randomUUID() + "@example.test", password: "sample-password" }));
function pdf(text: string) {
  const escaped = text.replace(/[\\()]/g, character => "\\" + character);
  const lines = escaped.split("\n").map(line => "(" + line + ") Tj");
  const stream = "BT /F1 14 Tf 18 TL 50 700 Td " + lines.join(" T* ") + " ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  let bytes = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = bytes.length;
    bytes += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
    return offset;
  });
  const start = bytes.length;
  return bytes + "xref\n0 6\n0000000000 65535 f \n" + offsets.map(offset =>
    String(offset).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + start + "\n%%EOF\n";
}
function file(text: string, name: string) {
  const form = new FormData();
  form.append("file", new Blob([name.endsWith(".pdf") ? pdf(text) : text]), name);
  return { method: "POST", body: form };
}
const ask = (question: string) => call("chat", 200, json({ question }));

async function main() {
  await call("documents", 401);
  await register();
  const owner = cookie;
  const doc = await call("documents", 201, file("Annual leave allowance is 18 days per calendar year.", "Handbook.pdf"));
  assert.match((await call("account/login", 401, json({ email: "nobody@example.test", password: "bad" }))).error, /Incorrect email or password/);
  assert.match((await call("documents", 409, file("Duplicate", "Handbook.pdf"))).error, /Replace/);
  let response = await ask("What is the annual leave allowance?");
  assert.match(response.answer, /18 days/);
  assert.equal(response.sources[0].page, 1);
  assert.equal(response.sources[0].version, 1);
  cookie = "";
  await register();
  assert.deepEqual(await call("documents", 200), []);
  assert.equal((await ask("What is the annual leave allowance?")).mode, "insufficient");
  await call("documents/" + doc.id, 404, { method: "DELETE" });
  await call("documents/" + doc.id, 404, file("Other account", "Other.txt"));
  cookie = owner;
  await call("documents/" + doc.id, 422, file("", "Bad.zip"));
  assert.match((await ask("What is the annual leave allowance?")).answer, /18 days/);
  await call("documents/" + doc.id, 200, file("Annual leave allowance is 24 days per calendar year.", "Handbook.txt"));
  response = await ask("What is the annual leave allowance?");
  assert.match(response.answer, /24 days/);
  assert.equal(response.sources[0].version, 2);
  assert.equal((await ask("What about whale migration?")).mode, "insufficient");
  await call("documents/" + doc.id, 200, { method: "DELETE" });
  assert.deepEqual(await call("documents", 200), []);
  assert.equal((await ask("What is the annual leave allowance?")).mode, "insufficient");
  const resume = await call("documents", 201, file(
    "Example Person. +1 (202) 555-0147.\nEducation: Computer Science. Skills: TypeScript.\nSoftware developer with 1.6+ years of experience.\nEmployment History: Example Labs, Software Engineer 08/2025.\nSample Studio, Developer Intern 07/2024.",
    "Sample resume.pdf",
  ));
  const phone = await ask("what is the phone number in the doc");
  assert.match(phone.answer, /555-0147/);
  assert.equal(phone.sources[0].page, 1);
  const overview = await ask("what does the doc is about explain");
  assert.match(overview.answer, /résumé/);
  assert.equal(overview.sources[0].documentId, resume.id);
  assert.match((await ask("what does the doc says")).answer, /résumé/);
  const experience = await ask("work experience of the candidate");
  assert.match(experience.answer, /Example Labs, Software Engineer/);
  assert.equal(experience.sources[0].documentId, resume.id);
  const duration = await ask("How many years of experience do i have");
  assert.equal(duration.answer, "1.6+ years of experience.");
  assert.equal(duration.sources[0].page, 1);
  const employers = await ask("what are the companies I worked on in my experience");
  assert.match(employers.answer, /Example Labs and Sample Studio/);
  assert.equal(employers.sources[0].page, 1);
  const typo = await ask("what are the compaby i worked on in my experience");
  assert.equal(typo.answer, employers.answer);
  const informal = await ask("what all company I worked on in my experience?");
  assert.equal(informal.answer, "Employers listed in the cited work history: Example Labs and Sample Studio.");
  await call("documents/" + resume.id, 200, { method: "DELETE" });
  await call("documents", 201, file(
    "EDUCATION\nMaster of Computer Application, VIT University 06/2024\nBachelor of Computer Application, VIT University 06/2020\nBachelor of Science, Other University 06/2019",
    "Education.pdf",
  ));
  const degree = await ask("What degree did I earn at VIT University?");
  assert.match(degree.answer, /Master of Computer Application at VIT University/);
  assert.match(degree.answer, /Bachelor of Computer Application at VIT University/);
  assert.doesNotMatch(degree.answer, /Other University/);
  assert.equal(degree.sources[0].page, 1);
  const table = await call("documents", 201, file(
    "Plan        Monthly price\nStandard    25 USD\nPremium     45 USD",
    "Pricing.pdf",
  ));
  const pricing = await ask("What is the monthly price for Premium?");
  assert.equal(pricing.sources[0].documentId, table.id);
  assert.match(pricing.sources[0].text, /Standard[^\n]+25 USD\s*\n\s*Premium[^\n]+45 USD/);
  await call("documents/" + table.id, 200, { method: "DELETE" });
  const parking = await call("documents", 201, file("Employee parking costs 35 dollars per month.", "Parking.txt"));
  const paraphrase = await ask("What is the price of leaving a vehicle at work?");
  assert.equal(paraphrase.answer, "35 dollars per month");
  assert.equal(paraphrase.sources[0].documentId, parking.id);
  assert.equal((await ask("Is a permit required for employee parking?")).mode, "insufficient");
  await call("documents/" + parking.id, 200, { method: "DELETE" });
  const technical = await call("documents", 201, file([
    "Software developer with 1.6+ years of experience.",
    "Work History",
    "Resolved production issues through root cause analysis, using New Relic and Grafana for application monitoring.",
    "Skills",
    "Languages: JavaScript, Python, Java.",
    "Databases: MySQL, PostgreSQL, MongoDB.",
    "Tools: Git, Jira and Docker.",
  ].join("\n"), "Technical profile.txt"));
  const databases = await ask("Which databases have I used?");
  assert.equal(databases.answer, "MySQL, PostgreSQL, MongoDB");
  assert.equal(databases.sources[0].documentId, technical.id);
  const tools = await ask("Which tools did I use to investigate production issues?");
  assert.equal(tools.answer, "New Relic and Grafana");
  assert.equal(tools.sources[0].documentId, technical.id);
  assert.equal((await ask("What salary did I earn?")).mode, "insufficient");
  const history = await call("documents", 201, file([
    "EXPERIENCE",
    "Tenant Inc., Software Engineer 08/2025",
    "Built UI components with Vue.js.",
    "Effy, Junior Developer Intern 07/2024",
    "Chennai, India",
    "Developed web applications and REST APIs using JavaScript and Node.js.",
    "Worked on backend logic and workflow automations to improve operational efficiency.",
    "Collaborated in an Agile team using Git and Jira for sprint-based development.",
    "EDUCATION",
  ].join("\n"), "Work History.txt"));
  const internship = await ask("What did I work on during my internship at Effy?");
  assert.match(internship.answer, /backend logic and workflow automations/);
  assert.equal(internship.sources[0].documentId, history.id);
  await call("logout", 200, { method: "POST" });
  cookie = owner;
  await call("documents", 401);
  console.log("Passed: auth, PDF page citation, account isolation, failed replacement, versioning, abstention, deletion and logout.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
