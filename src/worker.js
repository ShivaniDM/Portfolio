import { EmailMessage } from "cloudflare:email";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const field = (form, key, max) =>
  String(form.get(key) ?? "").replace(/\r/g, "").trim().slice(0, max);

const encodeHeader = (text) => {
  const flat = text.replace(/[\r\n]+/g, " ");
  if (/^[\x20-\x7e]*$/.test(flat)) return flat.replace(/["\\<>]/g, "");
  const bytes = new TextEncoder().encode(flat);
  return `=?UTF-8?B?${btoa(String.fromCharCode(...bytes))}?=`;
};

const buildMessage = (env, name, email, message) =>
  [
    `From: Portfolio contact form <${env.FROM_ADDRESS}>`,
    `To: <${env.TO_ADDRESS}>`,
    `Reply-To: ${encodeHeader(name)} <${email}>`,
    `Subject: ${encodeHeader(`Portfolio message from ${name}`)}`,
    `Message-ID: <${crypto.randomUUID()}@${env.FROM_ADDRESS.split("@")[1]}>`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    `${name} <${email}>`,
    "",
    ...message.split("\n"),
  ].join("\r\n");

const contact = async (request, env) => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Forbidden" }, 403);

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  if (field(form, "company", 200)) return json({ ok: true });

  const name = field(form, "name", 120);
  const email = field(form, "email", 200);
  const message = field(form, "message", 5000);
  if (!name || !EMAIL.test(email) || !message) return json({ error: "Missing or invalid fields" }, 422);

  try {
    const raw = buildMessage(env, name, email, message);
    await env.CONTACT.send(new EmailMessage(env.FROM_ADDRESS, env.TO_ADDRESS, raw));
  } catch {
    return json({ error: "Could not send" }, 502);
  }
  return json({ ok: true });
};

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/contact") return contact(request, env);
    return env.ASSETS.fetch(request);
  },
};
