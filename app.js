// The frontend server proxies /api to the backend on port 5000. Keeping this
// relative avoids browser CORS issues while still using a separate API server.
// Live Server (5501) serves static files only; its API is the Node server on 5000.
const apiBase = window.__API_BASE__ || (window.location.port === "5501" ? "http://127.0.0.1:5000" : "");
const tokenKey = "rozla_token";
const sessionTokenKey = "rozla_session_token";
const mockModeKey = "instaclone:mock:enabled";

const state = {
  token: localStorage.getItem(tokenKey) || sessionStorage.getItem(sessionTokenKey) || "",
  user: null,
  posts: [],
  users: [],
  stories: [],
  messages: [],
  notifications: [],
  currentPost: null,
  nextOffset: 0,
  scope: "for-you",
  mediaDataUrl: "",
  mediaType: "image",
  avatarDataUrl: "",
  mockMode: storageService.get("mock:enabled", false),
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

async function api(path, options = {}) {
  // This guard deliberately sits before fetch: mock mode never touches the API.
  if (state.mockMode) throw new Error("Mode mock actif");
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  let response;
  try {
    response = await fetch(`${apiBase}${path}`, { ...options, headers, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request la echwe.");
  return data;
}

const mockPosts = [
  { id: "mock_1", type: "reel", title: "Konpa challenge", caption: "Nouvo vibe nan lakou a.", mediaUrl: "assets/hero-dance.png", mediaType: "image", shares: 184, likeCount: 12, commentCount: 1, comments: [], createdAt: new Date().toISOString(), user: { id: "mock_dance", username: "dance509", displayName: "Dance509", avatar: "assets/avatar-1.png" } },
  { id: "mock_2", type: "post", title: "Studio night", caption: "M ap prepare yon nouvo son pou weekend la.", mediaUrl: "assets/studio.png", mediaType: "image", shares: 41, likeCount: 8, commentCount: 0, comments: [], createdAt: new Date(Date.now() - 3600000).toISOString(), user: { id: "mock_wisie", username: "wisiestar", displayName: "Wisie Star", avatar: "assets/avatar-2.png" } },
];

const mockStories = [
  { id: "mock_story", mediaUrl: "assets/discover-creator.png", mediaType: "image", caption: "Behind the scene", viewed: false, user: { username: "wisiestar", avatar: "assets/avatar-2.png" } },
];

const mockUsers = [
  { id: "mock_dance", username: "dance509", displayName: "Dance509", avatar: "assets/avatar-1.png", bio: "Danse et culture Konpa.", role: "USER", followerCount: 120, followingCount: 34, following: false },
  { id: "mock_wisie", username: "wisiestar", displayName: "Wisie Star", avatar: "assets/avatar-2.png", bio: "Créatrice vidéo et musique.", role: "USER", followerCount: 88, followingCount: 21, following: false },
];

const subscriptionPlans = MonetizationEngine.config.subscriptionPlans;
const routes = {
  "/": "feed", "/home": "feed", "/explore": "discover", "/reels": "reels", "/messages": "messages",
  "/notifications": "notifications", "/create": "create", "/profile": "profile", "/shop": "shop",
  "/monetization": "monetization", "/verified": "verified", "/admin": "admin",
};
const paths = Object.fromEntries(Object.entries(routes).map(([path, view]) => [view, path]));

function isAdmin() {
  return state.user?.role === "ADMIN";
}

function mockUser(username, role = "USER") {
  const known = mockUsers.find((user) => user.username === username);
  return known || { id: `mock_${username}`, username, displayName: username, avatar: "assets/avatar-3.png", bio: "Nouveau membre d’Instaclone.", role, followerCount: 0, followingCount: 0 };
}

function fmt(number) {
  if (number >= 1_000_000) return `${(number / 1_000_000).toFixed(1)}M`;
  if (number >= 1_000) return `${(number / 1_000).toFixed(1)}K`;
  return String(number || 0);
}

function timeAgo(iso) {
  const seconds = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

function setStatus(ok, text) {
  $("#backendStatus").textContent = text;
  $("#backendStatus").classList.toggle("online", ok);
  $("#backendStatus").classList.toggle("offline", !ok);
}

function showView(viewName, { updateUrl = true } = {}) {
  if (!state.user) {
    if (location.pathname !== "/login") history.replaceState({}, "", "/login");
    return;
  }
  if (viewName === "admin" && !isAdmin()) return showView("feed");
  if (updateUrl && paths[viewName] && location.pathname !== paths[viewName]) history.pushState({}, "", paths[viewName]);
  $$(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.view === viewName));
  $$(".view").forEach((view) => view.classList.toggle("active-view", view.id === viewName));
  if (viewName === "messages") loadMessages();
  if (viewName === "notifications") loadNotifications();
  if (viewName === "profile") renderProfile();
  if (viewName === "admin") loadAdmin();
  if (viewName === "reels") renderGrids();
  if (viewName === "shop") renderShop();
  if (viewName === "verified") renderVerified();
  if (viewName === "monetization") renderMonetization();
}

function routeFromLocation() {
  const path = location.pathname.replace(/\/$/, "") || "/";
  if (["/login", "/register", "/forgot-password"].includes(path)) {
    if (state.user) return showView("feed");
    showAuthMode(path === "/register" ? "register" : "login");
    return;
  }
  const view = routes[path];
  if (!view) {
    if (!state.user) history.replaceState({}, "", "/login");
    else showView("notfound", { updateUrl: false });
    return;
  }
  showView(view, { updateUrl: false });
}

function renderAuth() {
  const loggedIn = Boolean(state.user);
  document.body.classList.toggle("auth-locked", !loggedIn);
  $("#authButton").textContent = loggedIn ? `@${state.user.username}` : "Connexion";
  $(".admin-only").classList.toggle("is-hidden", !isAdmin());
  $(".creator-only").classList.toggle("is-hidden", !["CREATOR", "ADMIN"].includes(state.user?.role));
  $("#profileLogoutButton").classList.toggle("is-hidden", !loggedIn);
  if (loggedIn) {
    $("#authStatus").textContent = `Ou konekte kom ${state.user.displayName}.`;
    $("#authPanel").classList.add("is-hidden");
  } else {
    $("#authStatus").textContent = "Demo user: wisiestar / rozla123. Admin: admin / admin123.";
    $("#authPanel").classList.remove("is-hidden");
  }
}

function renderVerified() {
  const plan = subscriptionPlans[0];
  $("#verifiedPlan").innerHTML = `<div class="verified-plan"><span class="verified-badge" aria-label="Vérifié">✓</span><strong>${plan.name}</strong><span>${plan.price.toFixed(2)} ${plan.currency} / ${plan.period}</span></div>`;
  const verified = Boolean(state.user?.verified);
  $("#subscribeVerifiedButton").disabled = verified;
  $("#subscribeVerifiedButton").textContent = verified ? "Votre compte est vérifié" : "S’abonner";
}

function renderShop() {
  const query = $("#shopSearch").value.trim().toLowerCase();
  const products = state.mockMode ? mockService.data().products : [];
  const visible = products.filter((item) => !query || `${item.name} ${item.category}`.toLowerCase().includes(query));
  $("#shopGrid").innerHTML = visible.length ? visible.map((item) => `<article class="shop-product"><img src="${item.image}" alt="${item.name}" /><small>${item.category}</small><strong>${item.name}</strong><span>${item.description}</span><footer><strong>${item.price.toFixed(2)} ${item.currency}</strong><button data-buy-product="${item.id}" ${item.stock ? "" : "disabled"}>${item.stock ? "Acheter" : "Épuisé"}</button></footer></article>`).join("") : `<p class="muted">Aucun produit disponible.</p>`;
}

function renderMonetization() {
  const data = state.mockMode ? mockService.data() : { transactions: [], tips: [], orders: [] };
  const wallet = state.user ? MonetizationEngine.wallet(data, state.user.id) : { available: 0 };
  const stats = MonetizationEngine.stats(data);
  $("#monetizationStats").innerHTML = [["Solde disponible", `$${wallet.available.toFixed(2)}`], ["Revenus plateforme", `$${stats.totalRevenue.toFixed(2)}`], ["Pourboires", data.tips.length], ["Ventes", data.orders.length], ["Impressions publicitaires", stats.impressions], ["CTR publicitaire", `${stats.ctr}%`]].map(([label, value]) => `<article><strong>${value}</strong><span>${label}</span></article>`).join("");
}

function mediaMarkup(item, className = "") {
  if (item.mediaType === "video") {
    const poster = item.thumbnailUrl ? ` poster="${item.thumbnailUrl}"` : "";
    return `<video class="${className}" src="${item.videoUrl || item.mediaUrl}"${poster} controls autoplay muted playsinline loop preload="metadata"></video>`;
  }
  return `<img class="${className}" src="${item.mediaUrl}" alt="${item.title || item.caption || "media"}" />`;
}

function renderPost(post) {
  if (!post) {
    $("#mediaMount").innerHTML = `<div class="empty-state">Aucune publication à afficher.</div>`;
    return;
  }
  state.currentPost = post;
  $("#mediaMount").innerHTML = mediaMarkup(post);
  $("#postUser").textContent = `@${post.user.username}`;
  $("#postCaption").textContent = post.caption || post.title;
  $("#activePostTitle").textContent = post.title;
  $("#likeCount").textContent = fmt(post.likeCount);
  $("#commentCount").textContent = fmt(post.commentCount);
  $("#shareCount").textContent = fmt(post.shares);
  $("#likeButton").classList.toggle("liked", post.liked);
  $("#followButton").textContent = post.followingOwner ? "Abonné·e" : "Suivre";
  $("#followButton").disabled = Boolean(post.user.isMe);
  renderComments(post.comments || []);
}

function renderComments(comments) {
  $("#commentsList").innerHTML =
    comments.length === 0
      ? `<p class="muted">Aucun commentaire pour le moment.</p>`
      : comments
          .map((comment) => `<article><strong>@${comment.user?.username || "user"}</strong><span>${comment.text}</span></article>`)
          .join("");
}

function renderMiniFeed() {
  $("#miniFeed").innerHTML = state.posts
    .map(
      (post) => `
        <button data-post="${post.id}">
          <span>${post.type === "reel" ? "Reel" : "Post"}</span>
          <strong>${post.title}</strong>
          <small>@${post.user.username} · ${fmt(post.likeCount)} J’aime · ${timeAgo(post.createdAt)}</small>
        </button>
      `,
    )
    .join("");
}

function renderStories() {
  $("#storiesList").innerHTML =
    state.stories.length === 0
      ? `<span class="muted">Aucune story active.</span>`
      : state.stories
          .map(
            (story) => `
              <button class="story ${story.viewed ? "viewed" : ""}" data-story="${story.id}">
                <img src="${story.user.avatar}" alt="${story.user.username}" />
                <small>@${story.user.username}</small>
              </button>
            `,
          )
          .join("");
}

function cardMarkup(post) {
  return `
    <article data-post="${post.id}">
      ${mediaMarkup(post)}
      <div>
        <strong>${post.title}</strong>
        <small>@${post.user.username} · ${fmt(post.likeCount)} J’aime</small>
      </div>
    </article>
  `;
}

function renderGrids() {
  $("#discoverGrid").innerHTML = state.posts.map(cardMarkup).join("");
  $("#reelsGrid").innerHTML = state.posts.filter((post) => post.type === "reel").map(cardMarkup).join("");
  $("#searchSummary").textContent = `${state.posts.length} publications · ${state.users.length} comptes`;
  $("#peopleGrid").innerHTML = state.users
    .map(
      (user) => `
        <article>
          <img src="${user.avatar}" alt="${user.username}" />
          <div><strong>@${user.username}</strong><small>${user.bio || ""}</small></div>
          <button data-follow="${user.id}" ${user.isMe ? "disabled" : ""}>${user.following ? "Abonné·e" : "Suivre"}</button>
        </article>
      `,
    )
    .join("");
}

function renderMessages() {
  $("#messageList").innerHTML =
    state.messages.length === 0
      ? `<p class="muted">Aucun message.</p>`
      : state.messages
          .map((message) => {
            const mine = state.user && message.fromUserId === state.user.id;
            const partner = mine ? message.to : message.from;
            return `<article class="${mine ? "mine" : ""}"><strong>@${partner?.username || "user"}</strong><p>${message.text}</p><small>${timeAgo(message.createdAt)}</small></article>`;
          })
          .join("");
}

function notificationInfo(type) {
  return {
    like: ["♥", "a aimé votre publication"],
    comment: ["●", "a commenté votre publication"],
    follow: ["+", "s’est abonné à votre compte"],
    share: ["↗", "a partagé votre publication"],
    message: ["✉", "vous a envoyé un message"],
  }[type] || ["●", "a une nouvelle activité"];
}

function renderNotifications() {
  $("#notificationList").innerHTML = state.notifications.length === 0
    ? `<p class="muted">Vous n’avez aucune notification pour le moment.</p>`
    : state.notifications.map((item) => {
        const [icon, label] = notificationInfo(item.type);
        const actor = item.actor || {};
        return `<article class="notification-item ${item.read ? "" : "unread"}"><span class="notification-icon">${icon}</span><img src="${actor.avatar || "assets/avatar-3.png"}" alt="" /><div><strong>@${actor.username || "utilisateur"}</strong> <span>${label}</span><small>${timeAgo(item.createdAt)}</small></div>${item.read ? "" : `<span class="unread-dot"></span>`}</article>`;
      }).join("");
}

function renderProfile() {
  if (!state.user) {
    $("#profileName").textContent = "@guest";
    $("#profileBio").textContent = "Connectez-vous pour voir votre profil.";
    $("#profilePostsGrid").innerHTML = "";
    return;
  }
  $("#profileAvatar").src = state.user.avatar;
  $("#profileName").textContent = `@${state.user.username}`;
  $("#profileBio").textContent = state.user.bio || "";
  $("#profileFollowers").innerHTML = `${fmt(state.user.followerCount)}<span>Abonnés</span>`;
  $("#profileFollowing").innerHTML = `${fmt(state.user.followingCount)}<span>Abonnements</span>`;
  const mine = state.posts.filter((post) => post.user.id === state.user.id);
  $("#profilePosts").innerHTML = `${mine.length}<span>Publications</span>`;
  $("#editDisplayName").value = state.user.displayName;
  $("#editBio").value = state.user.bio || "";
  $("#profilePostsGrid").innerHTML = mine.map(cardMarkup).join("");
}

function requireLogin(message) {
  if (state.user) return true;
  $("#authPanel").classList.remove("is-hidden");
  $("#authStatus").textContent = message;
  return false;
}

function showAuthMode(mode) {
  const registering = mode === "register";
  $("#loginForm").classList.toggle("is-hidden", registering);
  $("#registerForm").classList.toggle("is-hidden", !registering);
  $("#authTitle").textContent = registering ? "Créez votre compte" : "Connectez-vous à Instaclone";
  $("#authStatus").textContent = registering ? "Créez votre espace en quelques instants." : "Compte démo : wisiestar / rozla123. Admin : admin / admin123.";
}

function validateAuthForm(mode) {
  const form = mode === "register" ? $("#registerForm") : $("#loginForm");
  const error = mode === "register" ? $("#registerError") : $("#loginError");
  const values = [...form.querySelectorAll("input")];
  if (values.some((input) => !input.value.trim())) {
    error.textContent = "Veuillez remplir tous les champs.";
    return false;
  }
  if (!form.checkValidity()) {
    error.textContent = "Vérifiez les informations saisies.";
    return false;
  }
  if (mode === "register" && $("#registerPassword").value !== $("#registerPasswordConfirm").value) {
    error.textContent = "Les mots de passe ne correspondent pas.";
    return false;
  }
  error.textContent = "";
  return true;
}

async function authenticate(mode) {
  if (!validateAuthForm(mode)) return;
  const button = mode === "register" ? $("#registerButton") : $("#loginButton");
  const errorTarget = mode === "register" ? $("#registerError") : $("#loginError");
  if (button.disabled) return;
  button.disabled = true;
  const label = button.textContent;
  button.textContent = mode === "register" ? "Création..." : "Connexion...";
  try {
    const payload = mode === "register"
      ? { username: $("#registerName").value.trim(), displayName: $("#registerDisplayName").value.trim(), email: $("#registerEmail").value.trim(), password: $("#registerPassword").value }
      : { username: $("#authName").value.trim(), password: $("#authPassword").value };
    let data;
    if (state.mockMode) {
      if (mode === "login" && !((payload.username === "wisiestar" && payload.password === "rozla123") || (payload.username === "admin" && payload.password === "admin123"))) {
        throw new Error("Identifiant ou mot de passe incorrect.");
      }
      data = mockService.login(payload.username, payload.password);
    } else {
      data = await api(mode === "register" ? "/api/auth/register" : "/api/auth/login", { method: "POST", body: JSON.stringify(payload) });
    }
    state.token = data.token;
    state.user = data.user;
    const persistent = mode === "register" || $("#rememberMe").checked;
    localStorage.removeItem(tokenKey);
    sessionStorage.removeItem(sessionTokenKey);
    (persistent ? localStorage : sessionStorage).setItem(persistent ? tokenKey : sessionTokenKey, state.token);
    renderAuth();
    await refreshAll();
    routeFromLocation();
  } catch (error) {
    errorTarget.textContent = error.message === "Login pa bon." ? "Identifiant ou mot de passe incorrect." : error.message;
    const unavailable = !state.mockMode && /failed to fetch|abort|request la echwe|backend offline/i.test(error.message);
    $("#networkError").classList.toggle("is-hidden", !unavailable);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

async function logout() {
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  state.token = "";
  state.user = null;
  localStorage.removeItem(tokenKey);
  sessionStorage.removeItem(sessionTokenKey);
  renderAuth();
  history.replaceState({}, "", "/login");
}

async function loadMe() {
  if (state.mockMode) {
    state.token = "";
    localStorage.removeItem(tokenKey);
    renderAuth();
    return;
  }
  if (!state.token) {
    renderAuth();
    return;
  }
  try {
    const data = await api("/api/me");
    state.user = data.user;
  } catch {
    state.token = "";
    localStorage.removeItem(tokenKey);
  }
  renderAuth();
}

async function loadFeed({ append = false, query = $("#searchInput").value.trim(), offset = 0 } = {}) {
  if (state.mockMode) {
    state.posts = mockPosts.filter((post) => !query || `${post.title} ${post.caption} ${post.user.username}`.toLowerCase().includes(query.toLowerCase()));
    state.nextOffset = null;
    setStatus(false, "Mode mock : données locales");
    renderPost(state.posts[0]);
    renderMiniFeed();
    renderGrids();
    return;
  }
  try {
    const data = await api(`/api/feed?scope=${state.scope}&limit=8&offset=${offset}${query ? `&q=${encodeURIComponent(query)}` : ""}`);
    state.posts = append ? [...state.posts, ...data.posts] : data.posts;
    state.nextOffset = data.nextOffset;
  } catch (error) {
    state.posts = mockPosts.filter((post) => !query || `${post.title} ${post.caption} ${post.user.username}`.toLowerCase().includes(query.toLowerCase()));
    state.nextOffset = null;
    setStatus(false, "Mode mock (API offline)");
  }
  renderPost(state.currentPost && append ? state.currentPost : state.posts[0]);
  renderMiniFeed();
  renderGrids();
}

async function loadStories() {
  if (state.mockMode) {
    state.stories = mockStories;
    renderStories();
    return;
  }
  try {
    const data = await api("/api/stories");
    state.stories = data.stories;
  } catch {
    state.stories = mockStories;
  }
  renderStories();
}

async function loadUsers(query = $("#searchInput").value.trim()) {
  if (state.mockMode) {
    state.users = mockUsers.filter((user) => !query || `${user.username} ${user.displayName}`.toLowerCase().includes(query.toLowerCase()));
    renderGrids();
    return;
  }
  const data = await api(`/api/users${query ? `?q=${encodeURIComponent(query)}` : ""}`);
  state.users = data.users;
  renderGrids();
}

async function loadMessages() {
  if (!state.user) return;
  if (state.mockMode) {
    state.messages = [];
    renderMessages();
    return;
  }
  const data = await api("/api/messages");
  state.messages = data.messages;
  renderMessages();
}

async function loadNotifications() {
  if (!state.user) return;
  if (state.mockMode) {
    state.notifications = [];
    renderNotifications();
    return;
  }
  const data = await api("/api/notifications");
  state.notifications = data.notifications;
  renderNotifications();
}

async function loadAdmin() {
  if (!isAdmin()) return;
  if (state.mockMode) {
    $("#adminStats").innerHTML = `<article><strong>${mockUsers.length}</strong><span>utilisateurs</span></article><article><strong>${mockPosts.length}</strong><span>publications</span></article>`;
    $("#adminUsers").innerHTML = mockUsers.map((user) => `<button>@${user.username}<span>${user.role}</span></button>`).join("");
    $("#adminPosts").innerHTML = mockPosts.map((post) => `<button>${post.title}<span>@${post.user.username}</span></button>`).join("");
    return;
  }
  const data = await api("/api/admin/summary");
  $("#adminStats").innerHTML = Object.entries(data.stats)
    .map(([key, value]) => `<article><strong>${fmt(value)}</strong><span>${key}</span></article>`)
    .join("");
  $("#adminUsers").innerHTML = data.users
    .map((user) => `<button data-admin-block="${user.id}">@${user.username}<span>${user.blocked ? "Blocked" : user.role}</span></button>`)
    .join("");
  $("#adminPosts").innerHTML = data.posts
    .map((post) => `<button data-admin-delete="${post.id}">${post.title}<span>@${post.user.username}</span></button>`)
    .join("");
}

async function refreshAll() {
  await Promise.all([loadFeed(), loadStories(), loadUsers()]);
  if (state.user) await Promise.all([loadMessages(), loadNotifications()]);
  renderProfile();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve("");
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function publishPost(event) {
  event.preventDefault();
  if (!requireLogin("Connectez-vous avant de publier.")) return;
  try {
    const isVideo = state.mediaType === "video";
    if (isVideo && !state.mediaDataUrl) throw new Error("Choisissez une vidéo avant de publier.");
    const data = await api(isVideo ? "/api/posts/upload" : "/api/posts", {
      method: "POST",
      body: JSON.stringify({
        title: $("#postTitle").value.trim(),
        caption: $("#postBody").value.trim(),
        tags: $("#postTags").value.split(",").map((tag) => tag.trim()).filter(Boolean),
        sound: $("#postSound").value.trim(),
        type: isVideo ? "reel" : $("#postType").value,
        mediaDataUrl: state.mediaDataUrl,
        mediaType: state.mediaType,
        isPublic: $("#isPublic").checked,
      }),
    });
    $("#publishStatus").textContent = "Publication partagée.";
    state.posts.unshift(data.post);
    renderPost(data.post);
    renderMiniFeed();
    renderGrids();
    renderProfile();
    $("#postForm").reset();
    state.mediaDataUrl = "";
    showView("feed");
  } catch (error) {
    $("#publishStatus").textContent = error.message;
  }
}

async function publishStory() {
  if (!requireLogin("Connectez-vous avant d’ajouter une story.")) return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*,video/*";
  input.addEventListener("change", async () => {
    const file = input.files[0];
    const mediaDataUrl = await readFileAsDataUrl(file);
    const mediaType = file && file.type.startsWith("video/") ? "video" : "image";
    const data = await api("/api/stories", { method: "POST", body: JSON.stringify({ mediaDataUrl, mediaType, caption: "Ma story" }) });
    state.stories.unshift(data.story);
    renderStories();
  });
  input.click();
}

function attachEvents() {
  $$(".nav-item").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
  $$("[data-view-jump]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.viewJump)));
  $("#authButton").addEventListener("click", () => $("#authPanel").classList.toggle("is-hidden"));
  $("#loginForm").addEventListener("submit", (event) => { event.preventDefault(); authenticate("login"); });
  $("#registerForm").addEventListener("submit", (event) => { event.preventDefault(); authenticate("register"); });
  $("#showRegisterButton").addEventListener("click", () => { showAuthMode("register"); history.pushState({}, "", "/register"); });
  $("#showLoginButton").addEventListener("click", () => { showAuthMode("login"); history.pushState({}, "", "/login"); });
  $("#forgotPasswordButton").addEventListener("click", () => {
    $("#loginError").textContent = "Saisissez votre adresse e-mail dans le futur formulaire de récupération ou contactez le support.";
  });
  $("#togglePasswordButton").addEventListener("click", () => {
    const input = $("#authPassword");
    const visible = input.type === "text";
    input.type = visible ? "password" : "text";
    $("#togglePasswordButton").textContent = visible ? "◉" : "◌";
    $("#togglePasswordButton").setAttribute("aria-label", visible ? "Afficher le mot de passe" : "Masquer le mot de passe");
    $("#togglePasswordButton").setAttribute("aria-pressed", String(!visible));
  });
  $("#profileLogoutButton").addEventListener("click", logout);
  $("#mockModeToggle").checked = state.mockMode;
  $("#mockModeToggle").addEventListener("change", (event) => {
    state.mockMode = event.target.checked;
    storageService.set("mock:enabled", state.mockMode);
    setStatus(!state.mockMode, state.mockMode ? "Mode mock : données locales" : "Connexion à l’API...");
  });
  $("#activateMockButton").addEventListener("click", () => {
    state.mockMode = true;
    storageService.set("mock:enabled", true);
    $("#mockModeToggle").checked = true;
    $("#networkError").classList.add("is-hidden");
    setStatus(false, "Mode mock : données locales");
    authenticate("login");
  });
  $("#subscribeVerifiedButton").addEventListener("click", () => {
    if (!requireLogin("Connectez-vous pour vous abonner.")) return;
    if (!state.mockMode) { $("#verifiedStatus").textContent = "Le paiement réel n’est pas configuré. Activez le Mode Mock."; return; }
    state.user = mockService.subscribeVerified(state.user.id, subscriptionPlans[0]);
    $("#verifiedStatus").textContent = "Paiement simulé — Mode Démonstration. Votre badge Verified est activé.";
    renderVerified(); renderAuth();
  });
  $("#shopSearch").addEventListener("input", renderShop);
  $("#shopGrid").addEventListener("click", (event) => {
    const button = event.target.closest("[data-buy-product]");
    if (!button || !requireLogin("Connectez-vous pour acheter.")) return;
    try {
      if (!state.mockMode) throw new Error("Les achats réels ne sont pas configurés. Activez le Mode Mock.");
      mockService.buyProduct(state.user.id, button.dataset.buyProduct);
      $("#shopStatus").textContent = "Commande enregistrée. Paiement simulé — Mode Démonstration.";
      renderShop(); renderMonetization();
    } catch (error) { $("#shopStatus").textContent = error.message; }
  });
  $$("[data-tip]").forEach((button) => button.addEventListener("click", () => {
    if (!requireLogin("Connectez-vous pour soutenir un créateur.")) return;
    try {
      if (!state.mockMode) throw new Error("Les pourboires réels ne sont pas configurés. Activez le Mode Mock.");
      mockService.tip(state.user.id, "mock_dance", button.dataset.tip);
      $("#monetizationStatus").textContent = "Pourboire envoyé avec succès. Paiement simulé — Mode Démonstration.";
      renderMonetization();
    } catch (error) { $("#monetizationStatus").textContent = error.message; }
  }));
  $("#withdrawButton").addEventListener("click", () => {
    try {
      if (!state.mockMode) throw new Error("Activez le Mode Mock pour simuler un retrait.");
      const amount = mockService.requestWithdrawal(state.user.id);
      $("#monetizationStatus").textContent = `Demande de retrait de $${amount.toFixed(2)} enregistrée en Mode Mock.`;
      renderMonetization();
    } catch (error) { $("#monetizationStatus").textContent = error.message; }
  });
  $$("#loginForm input, #registerForm input").forEach((input) => input.addEventListener("input", () => validateAuthForm(input.closest("form").id === "registerForm" ? "register" : "login")));
  window.addEventListener("popstate", routeFromLocation);
  $("#quickUploadButton").addEventListener("click", () => showView("create"));
  $("#notFoundHomeButton").addEventListener("click", () => showView("feed"));
  $("#addStoryButton").addEventListener("click", publishStory);

  $$(".scope-button").forEach((button) => {
    button.addEventListener("click", async () => {
      $$(".scope-button").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      state.scope = button.dataset.scope;
      await loadFeed();
    });
  });

  $("#searchInput").addEventListener("input", async () => {
    await Promise.all([loadFeed({ query: $("#searchInput").value.trim() }), loadUsers()]);
    showView("discover");
  });

  $("#loadMoreButton").addEventListener("click", () => {
    if (state.nextOffset !== null) loadFeed({ append: true, offset: state.nextOffset });
  });

  $("#miniFeed").addEventListener("click", (event) => {
    const button = event.target.closest("[data-post]");
    if (!button) return;
    renderPost(state.posts.find((post) => post.id === button.dataset.post));
  });

  ["discoverGrid", "reelsGrid", "profilePostsGrid"].forEach((id) => {
    $(`#${id}`).addEventListener("click", (event) => {
      const card = event.target.closest("[data-post]");
      if (!card) return;
      const post = state.posts.find((item) => item.id === card.dataset.post);
      if (post) {
        renderPost(post);
        showView("feed");
      }
    });
  });

  $("#peopleGrid").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-follow]");
    if (!button || !requireLogin("Connectez-vous avant de vous abonner.")) return;
    await api(`/api/users/${button.dataset.follow}/follow`, { method: "POST" });
    await Promise.all([loadUsers(), loadFeed()]);
  });

  $("#likeButton").addEventListener("click", async () => {
    if (!requireLogin("Connectez-vous avant d’aimer une publication.")) return;
    const data = await api(`/api/posts/${state.currentPost.id}/like`, { method: "POST" });
    state.currentPost.liked = data.liked;
    state.currentPost.likeCount = data.likeCount;
    renderPost(state.currentPost);
  });

  $("#shareButton").addEventListener("click", async () => {
    if (!state.currentPost) return;
    const data = await api(`/api/posts/${state.currentPost.id}/share`, { method: "POST" });
    state.currentPost.shares = data.shares;
    renderPost(state.currentPost);
    navigator.clipboard?.writeText(`${location.origin}${data.shareUrl}`).catch(() => {});
  });

  $("#followButton").addEventListener("click", async () => {
    if (!state.currentPost || !requireLogin("Connectez-vous avant de vous abonner.")) return;
    const data = await api(`/api/users/${state.currentPost.user.id}/follow`, { method: "POST" });
    state.currentPost.followingOwner = data.following;
    state.currentPost.user.followerCount = data.followerCount;
    renderPost(state.currentPost);
  });

  $("#commentForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state.currentPost || !requireLogin("Connectez-vous avant de commenter.")) return;
    const data = await api(`/api/posts/${state.currentPost.id}/comments`, {
      method: "POST",
      body: JSON.stringify({ text: $("#commentText").value.trim() }),
    });
    state.currentPost.comments.push(data.comment);
    state.currentPost.commentCount = data.commentCount;
    $("#commentText").value = "";
    renderPost(state.currentPost);
  });

  $("#mediaFile").addEventListener("change", async () => {
    const file = $("#mediaFile").files[0];
    state.mediaDataUrl = await readFileAsDataUrl(file);
    state.mediaType = file && file.type.startsWith("video/") ? "video" : "image";
    $("#uploadPreview").innerHTML = state.mediaType === "video"
      ? `<video src="${state.mediaDataUrl}" controls autoplay muted playsinline loop></video>`
      : `<img src="${state.mediaDataUrl || "assets/studio.png"}" alt="Preview" />`;
  });

  $("#postForm").addEventListener("submit", publishPost);

  $("#messageForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!requireLogin("Connectez-vous avant d’envoyer un message.")) return;
    await api("/api/messages", {
      method: "POST",
      body: JSON.stringify({ to: $("#messageTo").value.trim(), text: $("#messageText").value.trim() }),
    });
    $("#messageText").value = "";
    await loadMessages();
  });

  $("#markReadButton").addEventListener("click", async () => {
    if (!requireLogin("Connectez-vous pour voir vos notifications.")) return;
    await api("/api/notifications/read", { method: "POST" });
    await loadNotifications();
  });

  $("#profileForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!requireLogin("Connectez-vous pour modifier votre profil.")) return;
    const data = await api("/api/me", {
      method: "PATCH",
      body: JSON.stringify({
        displayName: $("#editDisplayName").value.trim(),
        bio: $("#editBio").value.trim(),
        avatarDataUrl: state.avatarDataUrl,
      }),
    });
    state.user = data.user;
    renderAuth();
    renderProfile();
  });

  $("#avatarFile").addEventListener("change", async () => {
    state.avatarDataUrl = await readFileAsDataUrl($("#avatarFile").files[0]);
  });

  $("#storiesList").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-story]");
    if (!button) return;
    const story = state.stories.find((item) => item.id === button.dataset.story);
    if (!story) return;
    $("#storyViewer").innerHTML = `${mediaMarkup(story)}<strong>@${story.user.username}</strong><p>${story.caption || ""}</p>`;
    $("#storyDialog").showModal();
    if (state.user) {
      await api(`/api/stories/${story.id}/view`, { method: "POST" });
      await loadStories();
    }
  });
  $("#closeStoryButton").addEventListener("click", () => $("#storyDialog").close());

  $("#refreshAdminButton").addEventListener("click", loadAdmin);
  $("#adminUsers").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-admin-block]");
    if (!button) return;
    await api(`/api/admin/users/${button.dataset.adminBlock}/block`, { method: "POST" });
    await loadAdmin();
  });
  $("#adminPosts").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-admin-delete]");
    if (!button) return;
    await api(`/api/admin/posts/${button.dataset.adminDelete}`, { method: "DELETE" });
    await Promise.all([loadAdmin(), loadFeed()]);
  });
}

async function boot() {
  attachEvents();
  if (state.mockMode) {
    setStatus(false, "Mode mock : données locales");
    renderAuth();
    routeFromLocation();
    return;
  }
  try {
    await api("/api/health");
    setStatus(true, "Connecté");
    await loadMe();
    await refreshAll();
    routeFromLocation();
  } catch (error) {
    setStatus(false, "Hors ligne");
    $("#authPanel").classList.remove("is-hidden");
    $("#authStatus").textContent = `Impossible de joindre le serveur : ${error.message}`;
    await Promise.all([loadFeed(), loadStories()]);
  }
}

boot();
