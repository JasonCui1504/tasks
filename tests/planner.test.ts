// Reading the year from planning.jascui.com through a saved sign-in, against a stand-in planner.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

process.env.TASKS_SESSION_SECRET = "test-secret";
const owner = `planner-test-${Date.now()}`;
let server: Server;
let password = "right";
let session = "s1";
let logins = 0;
let lib: typeof import("../lib/planner");
let db: Awaited<ReturnType<typeof import("../lib/db").getDb>>;

before(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.url === "/api/login") {
        logins++;
        if (JSON.parse(body).password !== password) return void res.writeHead(401).end("{}");
        return void res.writeHead(200, { "Set-Cookie": `tw_session=${session}; Path=/; HttpOnly` }).end("{}");
      }
      if (req.headers.cookie !== `tw_session=${session}`) return void res.writeHead(401).end("{}");
      res.writeHead(200).end(JSON.stringify({ year: Number(req.url!.split("/").pop()) }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  process.env.PLANNER_ORIGIN = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  lib = await import("../lib/planner");
  db = await (await import("../lib/db")).getDb();
});
after(() => {
  server.close();
});

const row = async () => (await db.execute({ sql: "SELECT * FROM planner_link WHERE owner = ?", args: [owner] })).rows[0];

test("connects once, and keeps the password encrypted", async () => {
  assert.equal((await lib.readPlanner(owner, 2027)).status.connected, false);
  await assert.rejects(lib.connectPlanner(owner, "", "wrong"), /didn't accept that password/);
  assert.equal(await row(), undefined);
  await lib.connectPlanner(owner, "", "right");
  assert.ok(!String((await row()).secret).includes("right"));
  assert.equal((await lib.readPlanner(owner, 2027)).planner?.year, 2027);
  assert.equal((await lib.readPlanner(`${owner}-other`, 2027)).planner, null, "someone else's login isn't used");
});

test("renews an expired session by itself", async () => {
  session = "s2";
  assert.equal((await lib.readPlanner(owner, 2028)).planner?.year, 2028);
  assert.equal((await row()).session, "s2");
});

test("a changed password asks to sign in again, and isn't retried", async () => {
  password = "new";
  session = "s3";
  assert.match((await lib.readPlanner(owner, 2027)).status.error!, /^Sign in/);
  const before = logins;
  assert.match((await lib.readPlanner(owner, 2027)).status.error!, /^Sign in/);
  assert.equal(logins, before);
  await lib.connectPlanner(owner, "", "new");
  assert.equal((await lib.readPlanner(owner, 2027)).planner?.year, 2027);
  await lib.disconnectPlanner(owner);
  assert.equal(await row(), undefined);
});
