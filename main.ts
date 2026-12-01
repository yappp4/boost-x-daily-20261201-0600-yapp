// boost-x-daily-20261201-0600 — entrypoint (Node 22, standard library only).
//
// The entry is the four X posts themselves: each one quotes a different
// @makefunai post from the pool, carries @makefunai and the account's play
// code in its own words, and lives at an address listed in POSTS.json at
// this repository's root. The house reads POSTS.json from the repository
// and scores the posts' reposts, quotes and likes through FxTwitter.
//
// All this program does, twice and deterministically, is carry POSTS.json
// into the harness output directory so the run records exactly which list
// was graded:
//
//   mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts
//
// It reads POSTS.json, checks its shape (an object with a "posts" array of
// at most four X status addresses, all from one account), and writes the
// same list back out as {"posts": [...]} with a trailing newline. It exits
// 0 and prints one line on success. A malformed list fails loudly instead
// of silently shipping a broken one: exit code 1 with the reason on
// stderr. No network, no wall clock, no files outside the repository, and
// no randomness — the two runs write byte-identical output.

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Resolve paths from this file's own location, never from process.cwd():
// the grader runs with cwd / and the repository at /bot, so a cwd-based
// path would point at the wrong place. import.meta.url always names the
// real repository root, and MAKEFUN_BOT_DIR overrides it when set.
const REPO_ROOT = process.env.MAKEFUN_BOT_DIR
  ? process.env.MAKEFUN_BOT_DIR
  : dirname(fileURLToPath(import.meta.url));

const POSTS_FILE = join(REPO_ROOT, "POSTS.json");
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const OUTPUT_PATH = join(OUTPUT_DIR, "POSTS.json");
const MAX_POSTS = 4;

// An X status address as X shows it: https://x.com/<handle>/status/<id>,
// the same on twitter.com, www. or mobile. before either, or
// /i/web/status/<id>; a query or fragment after it is read past.
const STATUS_URL =
  /^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/(?:i\/web\/status\/\d+|[^/?#]+\/status\/\d+)(?:[?#].*)?$/;

function fail(message: string): never {
  console.error(`boost-x-0600: ${message}`);
  process.exit(1);
}

function readPostList(): string[] {
  if (!existsSync(POSTS_FILE)) {
    fail(`POSTS.json missing at ${POSTS_FILE}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(POSTS_FILE, "utf8"));
  } catch (error) {
    fail(`cannot parse POSTS.json: ${(error as Error).message}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    fail('POSTS.json must be an object of the form {"posts": [...]}');
  }
  const posts = (parsed as { posts?: unknown }).posts;
  if (!Array.isArray(posts)) {
    fail('POSTS.json must hold a "posts" array');
  }
  if (posts.length === 0) {
    fail("POSTS.json names no posts");
  }
  if (posts.length > MAX_POSTS) {
    fail(`POSTS.json names ${posts.length} posts, at most ${MAX_POSTS} allowed`);
  }
  for (const entry of posts) {
    if (typeof entry !== "string" || !STATUS_URL.test(entry)) {
      fail(`not an X status address: ${String(entry)}`);
    }
  }
  // The house refuses a list whose posts come from more than one X
  // account, so catch that here, before submission, instead of at the
  // gate: every address naming a handle must name the first post's.
  const handleOf = (url: string): string | null => {
    const match = url.match(/(?:x\.com|twitter\.com)\/([^/?#]+)\/status\//);
    return match ? match[1].toLowerCase() : null;
  };
  const first = posts.map(handleOf).find((handle) => handle !== null);
  for (const entry of posts) {
    const handle = handleOf(entry);
    if (first !== undefined && handle !== null && handle !== first) {
      fail(`posts must all come from one X account: ${entry} is @${handle}, first post is @${first}`);
    }
  }
  return posts as string[];
}

function main(): void {
  const posts = readPostList();

  // Make sure the harness output directory exists, then place the post
  // list there, so both grading runs produce the identical file and the
  // result is fully deterministic.
  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(OUTPUT_PATH, `${JSON.stringify({ posts }, null, 2)}\n`, "utf8");

  // The harness collects outputs as another user, so the file must be
  // readable by everyone. Only the written file is chmodded — never the
  // output directory itself (on the grader /output is a root-owned mount
  // point, and chmodding it fails with EPERM).
  chmodSync(OUTPUT_PATH, 0o644);

  console.log(`boost-x-0600: wrote ${OUTPUT_PATH} (${posts.length} posts)`);
}

main();
