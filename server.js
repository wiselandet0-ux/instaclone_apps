const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 5000);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, "db.json");
const UPLOAD_DIR = path.join(ROOT, "assets", "uploads");
if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) throw new Error("JWT_SECRET est obligatoire en production.");
const JWT_SECRET = process.env.JWT_SECRET || "development-only-change-me";
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:3000,http://127.0.0.1:5501,http://localhost:5501").split(",");
const JWT_TTL_SECONDS = 60 * 60 * 24 * 7;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

function hashPassword(password, salt) {
  return crypto.createHash("sha256").update(`${salt}:${password}`).digest("hex");
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(7).toString("hex")}`;
}

function now() {
  return new Date().toISOString();
}

function base64Url(value) {
  return Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
}

function signJwt(user) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = { sub: user.id, role: user.role, iat: issuedAt, exp: issuedAt + JWT_TTL_SECONDS, jti: makeId("session") };
  const head = base64Url({ alg: "HS256", typ: "JWT" });
  const body = base64Url(payload);
  const signature = crypto.createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest("base64url");
  return { token: `${head}.${body}.${signature}`, payload };
}

function verifyJwt(token) {
  const [head, body, signature] = token.split(".");
  if (!head || !body || !signature) return null;
  const expected = crypto.createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest("base64url");
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
  } catch { return null; }
}

function seedDb() {
  const createdAt = now();
  return {
    users: [
      {
        id: "u_admin",
        username: "admin",
        displayName: "Rozla Admin",
        bio: "Admin panel ak moderasyon.",
        avatar: "assets/avatar-4.png",
        role: "ADMIN",
        followers: ["u_1", "u_2"],
        following: [],
        blocked: false,
        passwordSalt: "seed",
        passwordHash: hashPassword("admin123", "seed"),
        createdAt,
      },
      {
        id: "u_1",
        username: "dance509",
        displayName: "Dance509",
        bio: "Konpa, street dance, vibe lakay.",
        avatar: "assets/avatar-1.png",
        role: "USER",
        followers: ["u_2"],
        following: ["u_admin"],
        blocked: false,
        passwordSalt: "seed",
        passwordHash: hashPassword("rozla123", "seed"),
        createdAt,
      },
      {
        id: "u_2",
        username: "wisiestar",
        displayName: "Wisie Star",
        bio: "Kreyate videyo, dans, manje, mizik, ak style.",
        avatar: "assets/avatar-2.png",
        role: "USER",
        followers: ["u_admin"],
        following: ["u_1", "u_admin"],
        blocked: false,
        passwordSalt: "seed",
        passwordHash: hashPassword("rozla123", "seed"),
        createdAt,
      },
    ],
    posts: [
      {
        id: "p_1",
        userId: "u_1",
        type: "reel",
        title: "Konpa challenge",
        caption: "Nouvo vibe nan lakou a.",
        mediaUrl: "assets/hero-dance.png",
        mediaType: "image",
        videoUrl: "",
        thumbnailUrl: "assets/hero-dance.png",
        sound: "Original sound - Mika Ben",
        tags: ["konpaChallenge", "dance", "lakayStyle"],
        likes: ["u_2"],
        comments: [
          { id: "c_1", userId: "u_2", text: "Mwen renmen mouvman sa.", createdAt },
        ],
        shares: 184,
        views: 9200,
        isPublic: true,
        createdAt,
      },
      {
        id: "p_2",
        userId: "u_2",
        type: "post",
        title: "Studio night",
        caption: "M ap prepare yon nouvo son pou weekend la.",
        mediaUrl: "assets/studio.png",
        mediaType: "image",
        videoUrl: "",
        thumbnailUrl: "assets/studio.png",
        sound: "Original sound - Wisie Star",
        tags: ["music", "studio", "haiti"],
        likes: ["u_1"],
        comments: [],
        shares: 41,
        views: 3400,
        isPublic: true,
        createdAt,
      },
    ],
    stories: [
      {
        id: "st_1",
        userId: "u_2",
        mediaUrl: "assets/discover-creator.png",
        mediaType: "image",
        caption: "Behind the scene",
        viewers: ["u_1"],
        createdAt,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
    messages: [
      { id: "m_1", fromUserId: "u_1", toUserId: "u_2", text: "Ann fe collab sou beat la.", read: false, createdAt },
    ],
    notifications: [
      { id: "n_1", userId: "u_2", actorId: "u_1", type: "message", text: "Dance509 voye yon mesaj ba ou.", read: false, createdAt },
    ],
    sessions: [],
  };
}

function ensureDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(seedDb(), null, 2));
    return;
  }
  const db = readDbRaw();
  let changed = false;
  if (!db.posts && db.videos) {
    db.posts = db.videos.map((video) => ({ ...video, type: "reel", mediaType: "image", views: 0, isPublic: true }));
    delete db.videos;
    changed = true;
  }
  for (const key of ["users", "posts", "stories", "messages", "notifications", "sessions"]) {
    if (!Array.isArray(db[key])) {
      db[key] = [];
      changed = true;
    }
  }
  db.users.forEach((user) => {
    if (!user.role || !["ADMIN", "USER", "VENDEUR"].includes(user.role)) {
      user.role = user.username === "admin" ? "ADMIN" : "USER";
      changed = true;
    }
    if (typeof user.blocked !== "boolean") {
      user.blocked = false;
      changed = true;
    }
  });
  db.posts.forEach((post) => {
    if (!post.mediaType) {
      post.mediaType = /\.(mp4|webm|mov)$/i.test(post.mediaUrl || "") ? "video" : "image";
      changed = true;
    }
    if (!post.type) {
      post.type = "post";
      changed = true;
    }
    if (typeof post.videoUrl !== "string") {
      post.videoUrl = post.mediaType === "video" ? post.mediaUrl : "";
      changed = true;
    }
    if (typeof post.thumbnailUrl !== "string") {
      post.thumbnailUrl = post.mediaType === "image" ? post.mediaUrl : "";
      changed = true;
    }
    if (!Array.isArray(post.likes)) post.likes = [];
    if (!Array.isArray(post.comments)) post.comments = [];
    if (!Array.isArray(post.tags)) post.tags = [];
    if (typeof post.shares !== "number") post.shares = 0;
    if (typeof post.views !== "number") post.views = 0;
    if (typeof post.isPublic !== "boolean") post.isPublic = true;
  });
  if (!db.users.some((user) => user.username === "admin")) {
    db.users.unshift(seedDb().users[0]);
    changed = true;
  }
  if (changed) writeDb(db);
}

function readDbRaw() {
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8").replace(/^\uFEFF/, ""));
}

function readDb() {
  ensureDb();
  return readDbRaw();
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function sendJson(res, status, payload) {
  const allowedOrigin = res.allowedOrigin || "http://localhost:3000";
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  });
  res.end(JSON.stringify(payload));
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 25_000_000) {
        reject(new Error("Request la two gwo."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("JSON la pa valid."));
      }
    });
    req.on("error", reject);
  });
}

function tokenFrom(req) {
  const auth = req.headers.authorization || "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : "";
}

function currentUser(req, db) {
  const token = tokenFrom(req);
  const claims = verifyJwt(token);
  if (!claims || !db.sessions.some((item) => item.id === claims.jti && item.userId === claims.sub)) return null;
  const user = db.users.find((item) => item.id === claims.sub);
  return user && !user.blocked ? user : null;
}

function requireUser(req, res, db) {
  const user = currentUser(req, db);
  if (!user) sendError(res, 401, "Ou bezwen konekte.");
  return user;
}

function requireAdmin(req, res, db) {
  const user = requireUser(req, res, db);
  if (!user) return null;
  if (user.role !== "ADMIN") {
    sendError(res, 403, "Ou pa gen dwa admin.");
    return null;
  }
  return user;
}

function publicUser(user, viewer) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    bio: user.bio,
    avatar: user.avatar,
    role: user.role,
    blocked: Boolean(user.blocked),
    followerCount: user.followers.length,
    followingCount: user.following.length,
    following: viewer ? user.followers.includes(viewer.id) : false,
    isMe: viewer ? user.id === viewer.id : false,
  };
}

function commentDto(comment, db) {
  return { ...comment, user: publicUser(db.users.find((user) => user.id === comment.userId)) };
}

function postDto(post, db, viewer) {   
  const user = db.users.find((item) => item.id === post.userId);
  return {
    ...post,
    user: publicUser(user, viewer),
    comments: post.comments.map((comment) => commentDto(comment, db)),
    likeCount: post.likes.length,
    commentCount: post.comments.length,
    liked: viewer ? post.likes.includes(viewer.id) : false,
    followingOwner: viewer && user ? user.followers.includes(viewer.id) : false,
  };
}

function storyDto(story, db, viewer) {
  const user = db.users.find((item) => item.id === story.userId);
  return {
    ...story,
    user: publicUser(user, viewer),
    viewCount: story.viewers.length,
    viewed: viewer ? story.viewers.includes(viewer.id) : false,
  };
}

function notify(db, userId, actorId, type, text) {
  if (!userId || userId === actorId) return;
  db.notifications.unshift({ id: makeId("n"), userId, actorId, type, text, read: false, createdAt: now() });
}

function saveUpload(dataUrl, fallbackType) {
  const match = String(dataUrl || "").match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return "";
  const mime = match[1];
  const extByMime = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
  };
  const ext = extByMime[mime] || (fallbackType === "video" ? ".mp4" : ".png");
  const fileName = `${makeId("upload")}${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, fileName), Buffer.from(match[2], "base64"));
  return `assets/uploads/${fileName}`;
}

function createPost(db, user, body, { videoOnly = false } = {}) {
  const mediaType = String(body.mediaType || "image") === "video" ? "video" : "image";
  if (videoOnly && mediaType !== "video") throw new Error("Fichye a dwe yon videyo.");
  if (videoOnly && !String(body.mediaDataUrl || "").startsWith("data:video/")) {
    throw new Error("Chwazi yon fichye videyo avan ou voye li.");
  }
  const uploaded = saveUpload(body.mediaDataUrl, mediaType);
  const thumbnailUrl = saveUpload(body.thumbnailDataUrl, "image") || String(body.thumbnailUrl || "");
  const title = String(body.title || body.caption || "Nouvo videyo").trim();
  if (!title) throw new Error("Mete yon tit oswa yon caption.");
  return {
    id: makeId("p"), userId: user.id,
    type: String(body.type || "post") === "reel" || videoOnly ? "reel" : "post",
    title,
    caption: String(body.caption || "").trim(),
    mediaUrl: uploaded || String(body.mediaUrl || "assets/studio.png"),
    mediaType,
    videoUrl: mediaType === "video" ? (uploaded || String(body.videoUrl || "")) : "",
    thumbnailUrl,
    sound: String(body.sound || `Original sound - ${user.displayName}`).trim(),
    tags: Array.isArray(body.tags) ? body.tags.slice(0, 10).map(String) : ["rozla"],
    likes: [], comments: [], shares: 0, views: 0,
    isPublic: body.isPublic !== false, createdAt: now(),
  };
}

function paginate(items, url) {
  const limit = Math.min(Number(url.searchParams.get("limit") || 10), 30);
  const offset = Math.max(Number(url.searchParams.get("offset") || 0), 0);
  return { items: items.slice(offset, offset + limit), nextOffset: offset + limit < items.length ? offset + limit : null };
}

function routeStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
  const requested = urlPath === "/" || !path.extname(urlPath) ? "/index.html" : urlPath;
  const filePath = path.normalize(path.join(ROOT, requested));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(data);
  });
}

async function routeApi(req, res) {
  res.allowedOrigin = ALLOWED_ORIGINS.includes(req.headers.origin) ? req.headers.origin : ALLOWED_ORIGINS[0];
  const url = new URL(req.url, `http://${req.headers.host}`);
  const db = readDb();
  const viewer = currentUser(req, db);

  try {
    if (req.method === "GET" && url.pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, app: "Rozla", storage: "local-json", time: now() });
    }

    if (req.method === "POST" && url.pathname === "/api/auth/register") {
      const body = await readBody(req);
      const username = String(body.username || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const displayName = String(body.displayName || username).trim();
      if (username.length < 3) return sendError(res, 400, "Username dwe gen omwen 3 karakte.");
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendError(res, 400, "Adresse e-mail invalide.");
      if (password.length < 6) return sendError(res, 400, "Modpas la dwe gen omwen 6 karakte.");
      if (db.users.some((user) => user.username === username)) return sendError(res, 409, "Username sa deja itilize.");
      if (email && db.users.some((user) => user.email === email)) return sendError(res, 409, "Cette adresse e-mail est déjà utilisée.");
      const salt = crypto.randomBytes(12).toString("hex");
      const user = {
        id: makeId("u"),
        username,
        email,
        displayName,
        bio: "Nouvo kreyate sou Rozla.",
        avatar: "assets/avatar-3.png",
        role: "USER",
        followers: [],
        following: [],
        blocked: false,
        passwordSalt: salt,
        passwordHash: hashPassword(password, salt),
        createdAt: now(),
      };
      const { token, payload } = signJwt(user);
      db.users.push(user);
      db.sessions.push({ id: payload.jti, userId: user.id, expiresAt: new Date(payload.exp * 1000).toISOString(), createdAt: now() });
      writeDb(db);
      return sendJson(res, 201, { token, user: publicUser(user, user) });
    }

    if (req.method === "POST" && url.pathname === "/api/auth/login") {
      const body = await readBody(req);
      const username = String(body.username || "").trim().toLowerCase();
      const password = String(body.password || "");
      const user = db.users.find((item) => item.username === username || item.email === username);
      if (!user || user.blocked || user.passwordHash !== hashPassword(password, user.passwordSalt)) {
        return sendError(res, 401, "Login pa bon.");
      }
      const { token, payload } = signJwt(user);
      db.sessions.push({ id: payload.jti, userId: user.id, expiresAt: new Date(payload.exp * 1000).toISOString(), createdAt: now() });
      writeDb(db);
      return sendJson(res, 200, { token, user: publicUser(user, user) });
    }

    if (req.method === "POST" && url.pathname === "/api/auth/logout") {
      const claims = verifyJwt(tokenFrom(req));
      if (claims) db.sessions = db.sessions.filter((session) => session.id !== claims.jti);
      writeDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "GET" && url.pathname === "/api/me") {
      return sendJson(res, 200, { user: publicUser(viewer, viewer) });
    }

    if (req.method === "PATCH" && url.pathname === "/api/me") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const body = await readBody(req);
      user.displayName = String(body.displayName || user.displayName).trim().slice(0, 60);
      user.bio = String(body.bio || user.bio).trim().slice(0, 180);
      const uploaded = saveUpload(body.avatarDataUrl, "image");
      if (uploaded) user.avatar = uploaded;
      writeDb(db);
      return sendJson(res, 200, { user: publicUser(user, user) });
    }

    if (req.method === "GET" && url.pathname === "/api/feed") {
      const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
      const scope = String(url.searchParams.get("scope") || "for-you");
      let posts = db.posts.filter((post) => post.isPublic);
      if (scope === "following" && viewer) posts = posts.filter((post) => viewer.following.includes(post.userId));
      if (scope === "reels") posts = posts.filter((post) => post.type === "reel");
      if (q) {
        posts = posts.filter((post) => {
          const owner = db.users.find((user) => user.id === post.userId);
          return [post.title, post.caption, post.sound, ...(post.tags || []), owner?.username, owner?.displayName]
            .join(" ")
            .toLowerCase()
            .includes(q);
        });
      }
      posts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const page = paginate(posts, url);
      page.items.forEach((post) => (post.views += 1));
      writeDb(db);
      return sendJson(res, 200, { posts: page.items.map((post) => postDto(post, db, viewer)), nextOffset: page.nextOffset });
    }

    if (req.method === "POST" && url.pathname === "/api/posts") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const body = await readBody(req);
      const post = createPost(db, user, body);
      db.posts.unshift(post);
      notify(db, "u_admin", user.id, "post", `${user.username} pibliye ${post.type}.`);
      writeDb(db);
      return sendJson(res, 201, { post: postDto(post, db, user) });
    }

    if (req.method === "POST" && url.pathname === "/api/posts/upload") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const body = await readBody(req);
      const post = createPost(db, user, body, { videoOnly: true });
      db.posts.unshift(post);
      notify(db, "u_admin", user.id, "video", `${user.username} mete yon nouvo videyo.`);
      writeDb(db);
      return sendJson(res, 201, { post: postDto(post, db, user) });
    }

    const postMatch = url.pathname.match(/^\/api\/posts\/([^/]+)$/);
    if (req.method === "GET" && postMatch) {
      const post = db.posts.find((item) => item.id === postMatch[1]);
      if (!post) return sendError(res, 404, "Post pa jwenn.");
      return sendJson(res, 200, { post: postDto(post, db, viewer) });
    }

    const likeMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/like$/);
    if (req.method === "POST" && likeMatch) {
      const user = requireUser(req, res, db);
      if (!user) return;
      const post = db.posts.find((item) => item.id === likeMatch[1]);
      if (!post) return sendError(res, 404, "Post pa jwenn.");
      const index = post.likes.indexOf(user.id);
      const liked = index === -1;
      if (liked) {
        post.likes.push(user.id);
        notify(db, post.userId, user.id, "like", `${user.username} renmen post ou.`);
      } else {
        post.likes.splice(index, 1);
      }
      writeDb(db);
      return sendJson(res, 200, { liked, likeCount: post.likes.length });
    }

    const commentMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/comments$/);
    if (req.method === "POST" && commentMatch) {
      const user = requireUser(req, res, db);
      if (!user) return;
      const post = db.posts.find((item) => item.id === commentMatch[1]);
      if (!post) return sendError(res, 404, "Post pa jwenn.");
      const body = await readBody(req);
      const text = String(body.text || "").trim();
      if (!text) return sendError(res, 400, "Komante a vid.");
      const comment = { id: makeId("c"), userId: user.id, text, createdAt: now() };
      post.comments.push(comment);
      notify(db, post.userId, user.id, "comment", `${user.username} komante sou post ou.`);
      writeDb(db);
      return sendJson(res, 201, { comment: commentDto(comment, db), commentCount: post.comments.length });
    }

    const shareMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/share$/);
    if (req.method === "POST" && shareMatch) {
      const post = db.posts.find((item) => item.id === shareMatch[1]);
      if (!post) return sendError(res, 404, "Post pa jwenn.");
      post.shares += 1;
      if (viewer) notify(db, post.userId, viewer.id, "share", `${viewer.username} pataje post ou.`);
      writeDb(db);
      return sendJson(res, 200, { shares: post.shares, shareUrl: `/post/${post.id}` });
    }

    if (req.method === "GET" && url.pathname === "/api/stories") {
      const fresh = db.stories
        .filter((story) => new Date(story.expiresAt) > new Date())
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      return sendJson(res, 200, { stories: fresh.map((story) => storyDto(story, db, viewer)) });
    }

    if (req.method === "POST" && url.pathname === "/api/stories") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const body = await readBody(req);
      const mediaType = String(body.mediaType || "image") === "video" ? "video" : "image";
      const uploaded = saveUpload(body.mediaDataUrl, mediaType);
      const story = {
        id: makeId("st"),
        userId: user.id,
        mediaUrl: uploaded || String(body.mediaUrl || "assets/studio.png"),
        mediaType,
        caption: String(body.caption || "").trim(),
        viewers: [],
        createdAt: now(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
      db.stories.unshift(story);
      writeDb(db);
      return sendJson(res, 201, { story: storyDto(story, db, user) });
    }

    const storyViewMatch = url.pathname.match(/^\/api\/stories\/([^/]+)\/view$/);
    if (req.method === "POST" && storyViewMatch) {
      const user = requireUser(req, res, db);
      if (!user) return;
      const story = db.stories.find((item) => item.id === storyViewMatch[1]);
      if (!story) return sendError(res, 404, "Story pa jwenn.");
      if (!story.viewers.includes(user.id)) story.viewers.push(user.id);
      writeDb(db);
      return sendJson(res, 200, { viewed: true, viewCount: story.viewers.length });
    }

    if (req.method === "GET" && url.pathname === "/api/users") {
      const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
      const users = db.users
        .filter((user) => !user.blocked)
        .filter((user) => !q || [user.username, user.displayName, user.bio].join(" ").toLowerCase().includes(q))
        .map((user) => publicUser(user, viewer));
      return sendJson(res, 200, { users });
    }

    const userMatch = url.pathname.match(/^\/api\/users\/([^/]+)$/);
    if (req.method === "GET" && userMatch) {
      const user = db.users.find((item) => item.id === userMatch[1] || item.username === userMatch[1]);
      if (!user) return sendError(res, 404, "Itilizate pa jwenn.");
      const posts = db.posts.filter((post) => post.userId === user.id).map((post) => postDto(post, db, viewer));
      return sendJson(res, 200, { user: publicUser(user, viewer), posts });
    }

    const followMatch = url.pathname.match(/^\/api\/users\/([^/]+)\/follow$/);
    if (req.method === "POST" && followMatch) {
      const user = requireUser(req, res, db);
      if (!user) return;
      const target = db.users.find((item) => item.id === followMatch[1] || item.username === followMatch[1]);
      if (!target) return sendError(res, 404, "Itilizate pa jwenn.");
      if (target.id === user.id) return sendError(res, 400, "Ou pa ka swiv tet ou.");
      const index = target.followers.indexOf(user.id);
      const following = index === -1;
      if (following) {
        target.followers.push(user.id);
        if (!user.following.includes(target.id)) user.following.push(target.id);
        notify(db, target.id, user.id, "follow", `${user.username} ap swiv ou.`);
      } else {
        target.followers.splice(index, 1);
        user.following = user.following.filter((id) => id !== target.id);
      }
      writeDb(db);
      return sendJson(res, 200, { following, followerCount: target.followers.length });
    }

    if (req.method === "GET" && url.pathname === "/api/messages") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const messages = db.messages
        .filter((message) => message.fromUserId === user.id || message.toUserId === user.id)
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        .map((message) => ({
          ...message,
          from: publicUser(db.users.find((item) => item.id === message.fromUserId), user),
          to: publicUser(db.users.find((item) => item.id === message.toUserId), user),
        }));
      return sendJson(res, 200, { messages });
    }

    if (req.method === "POST" && url.pathname === "/api/messages") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const body = await readBody(req);
      const to = String(body.to || "").trim().toLowerCase();
      const text = String(body.text || "").trim();
      const target = db.users.find((item) => item.username === to || item.id === to);
      if (!target) return sendError(res, 404, "Moun ou vle voye mesaj la pa jwenn.");
      if (!text) return sendError(res, 400, "Mesaj la vid.");
      const message = { id: makeId("m"), fromUserId: user.id, toUserId: target.id, text, read: false, createdAt: now() };
      db.messages.push(message);
      notify(db, target.id, user.id, "message", `${user.username}: ${text.slice(0, 50)}`);
      writeDb(db);
      return sendJson(res, 201, { message });
    }

    if (req.method === "GET" && url.pathname === "/api/notifications") {
      const user = requireUser(req, res, db);
      if (!user) return;
      const notifications = db.notifications
        .filter((item) => item.userId === user.id)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map((item) => ({ ...item, actor: publicUser(db.users.find((userItem) => userItem.id === item.actorId), user) }));
      return sendJson(res, 200, { notifications, unread: notifications.filter((item) => !item.read).length });
    }

    if (req.method === "POST" && url.pathname === "/api/notifications/read") {
      const user = requireUser(req, res, db);
      if (!user) return;
      db.notifications.forEach((item) => {
        if (item.userId === user.id) item.read = true;
      });
      writeDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "GET" && url.pathname === "/api/admin/summary") {
      const admin = requireAdmin(req, res, db);
      if (!admin) return;
      return sendJson(res, 200, {
        stats: {
          users: db.users.length,
          posts: db.posts.length,
          stories: db.stories.length,
          messages: db.messages.length,
          notifications: db.notifications.length,
          shares: db.posts.reduce((sum, post) => sum + post.shares, 0),
        },
        users: db.users.map((user) => publicUser(user, admin)),
        posts: db.posts.map((post) => postDto(post, db, admin)),
      });
    }

    const adminUserMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)\/block$/);
    if (req.method === "POST" && adminUserMatch) {
      const admin = requireAdmin(req, res, db);
      if (!admin) return;
      const target = db.users.find((user) => user.id === adminUserMatch[1]);
      if (!target) return sendError(res, 404, "Itilizate pa jwenn.");
      if (target.id === admin.id) return sendError(res, 400, "Admin pa ka bloke tet li.");
      target.blocked = !target.blocked;
      writeDb(db);
      return sendJson(res, 200, { user: publicUser(target, admin) });
    }

    const adminPostMatch = url.pathname.match(/^\/api\/admin\/posts\/([^/]+)$/);
    if (req.method === "DELETE" && adminPostMatch) {
      const admin = requireAdmin(req, res, db);
      if (!admin) return;
      db.posts = db.posts.filter((post) => post.id !== adminPostMatch[1]);
      writeDb(db);
      return sendJson(res, 200, { ok: true });
    }

    return sendError(res, 404, "API route pa jwenn.");
  } catch (error) {
    return sendError(res, 400, error.message || "Request la pa bon.");
  }
}

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(req.headers.origin) ? req.headers.origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    });
    res.end();
    return;
  }
  if (req.url.startsWith("/api/")) {
    routeApi(req, res);
    return;
  }
  routeStatic(req, res);
});

ensureDb();
server.listen(PORT, () => {
  console.log(`Rozla running at http://localhost:${PORT}`);
});
