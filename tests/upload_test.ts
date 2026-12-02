// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals } from "@std/assert";
import { createApp } from "../src/app.ts";
import { createDb, migrate } from "../src/db.ts";

async function registerAndLogin(
  app: ReturnType<typeof createApp>,
  email: string,
): Promise<string> {
  await app.request("/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "secret123" }),
  });
  const res = await app.request("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "secret123" }),
  });
  return (await res.json()).token;
}

Deno.test("file upload rejects missing file (400), >1MB (413), and bad type (415)", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const uploadDir = await Deno.makeTempDir();
  const db = createDb(`file:${file}`);
  await migrate(db);
  const app = createApp(db, { uploadDir });

  const token = await registerAndLogin(app, "up-err@example.com");
  const auth = { authorization: `Bearer ${token}` };
  const task = await (await app.request("/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json", ...auth },
    body: JSON.stringify({ title: "Upload validation" }),
  })).json();

  // 400: missing file
  const emptyForm = new FormData();
  const r400 = await app.request(`/api/tasks/${task.id}/attachment`, {
    method: "POST",
    headers: auth,
    body: emptyForm,
  });
  assertEquals(r400.status, 400);

  // 413: file larger than 1 MB
  const bigForm = new FormData();
  bigForm.append(
    "file",
    new File([new Uint8Array(1_000_001)], "big.png", { type: "image/png" }),
  );
  const r413 = await app.request(`/api/tasks/${task.id}/attachment`, {
    method: "POST",
    headers: auth,
    body: bigForm,
  });
  assertEquals(r413.status, 413);

  // 415: disallowed MIME type
  const txtForm = new FormData();
  txtForm.append("file", new File(["hello"], "note.txt", { type: "text/plain" }));
  const r415 = await app.request(`/api/tasks/${task.id}/attachment`, {
    method: "POST",
    headers: auth,
    body: txtForm,
  });
  assertEquals(r415.status, 415);

  db.client.close();
});

Deno.test("file upload saves image and only owner can download it", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const uploadDir = await Deno.makeTempDir();
  const db = createDb(`file:${file}`);
  await migrate(db);
  const app = createApp(db, { uploadDir });

  const tokenA = await registerAndLogin(app, "up-a@example.com");
  const tokenB = await registerAndLogin(app, "up-b@example.com");
  const authA = { authorization: `Bearer ${tokenA}` };
  const authB = { authorization: `Bearer ${tokenB}` };

  const task = await (await app.request("/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json", ...authA },
    body: JSON.stringify({ title: "With image" }),
  })).json();

  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const form = new FormData();
  form.append("file", new File([pngBytes], "a.png", { type: "image/png" }));

  const upRes = await app.request(`/api/tasks/${task.id}/attachment`, {
    method: "POST",
    headers: authA,
    body: form,
  });
  assertEquals(upRes.status, 200);
  const upBody = await upRes.json();
  assertEquals(upBody.attachment.endsWith(".png"), true);
  assertEquals(upBody.attachment !== "a.png", true); // generated UUID name

  // Owner downloads it with image/png
  const dlRes = await app.request(`/api/tasks/${task.id}/attachment`, {
    headers: authA,
  });
  assertEquals(dlRes.status, 200);
  assertEquals(dlRes.headers.get("content-type"), "image/png");
  assertEquals(new Uint8Array(await dlRes.arrayBuffer()), pngBytes);

  // Another user gets 404
  const dlOther = await app.request(`/api/tasks/${task.id}/attachment`, {
    headers: authB,
  });
  assertEquals(dlOther.status, 404);

  db.client.close();
});
