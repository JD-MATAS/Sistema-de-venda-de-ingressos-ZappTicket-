let token = localStorage.getItem("zappticket_token") || "";
let currentUser = null;
let selectedEvent = null;
const $ = (id) => document.getElementById(id);
const api = async (url, options = {}) => {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (token) headers.Authorization = "Bearer " + token;
  const r = await fetch("/api" + url, { ...options, headers });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Ocorreu um erro.");
  return data;
};
const money = (v) =>
  Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const date = (v) =>
  new Date(v).toLocaleString("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
function toast(s) {
  $("toast").textContent = s;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 3200);
}
function showHome() {
  ["ordersSection", "panelSection", "authSection"].forEach(
    (x) => ($(x).hidden = true),
  );
  $("hero").hidden = false;
  $("eventos").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
  loadEvents();
}
function openAuth(mode) {
  $("authSection").hidden = false;
  $("ordersSection").hidden = true;
  $("panelSection").hidden = true;
  $("hero").hidden = true;
  $("eventos").hidden = true;
  const reg = mode === "register";
  $("authTitle").textContent = reg ? "Crie sua conta" : "Entre na sua conta";
  $("nameWrap").hidden = !reg;
  $("authPassword").autocomplete = reg ? "new-password" : "current-password";
  $("authSubmit").textContent = reg ? "Criar conta" : "Entrar";
  $("authSwitch").innerHTML = reg
    ? 'Já tem uma conta? <a href="#" onclick="openAuth(\'login\');return false">Entrar</a>'
    : 'Ainda não tem conta? <a href="#" onclick="openAuth(\'register\');return false">Criar conta</a>';
  $("authError").textContent = "";
}
function closeAuth() {
  showHome();
}
function closeModal() {
  $("modal").hidden = true;
}
function logout() {
  localStorage.removeItem("zappticket_token");
  token = "";
  currentUser = null;
  updateNav();
  showHome();
  toast("Você saiu da sua conta.");
}
function updateNav() {
  const logged = !!currentUser;
  $("loginBtn").hidden = logged;
  $("registerBtn").hidden = logged;
  $("logoutBtn").hidden = !logged;
  $("myTicketsLink").hidden = !logged;
  $("panelLink").hidden = !(
    logged && ["admin", "organizer"].includes(currentUser.role)
  );
}
async function boot() {
  $("year").textContent = new Date().getFullYear();
  if (token) {
    try {
      const r = await api("/auth/me");
      currentUser = r.user;
    } catch {
      token = "";
      localStorage.removeItem("zappticket_token");
    }
  }
  updateNav();
  loadEvents();
}
async function loadEvents() {
  try {
    const q = encodeURIComponent($("searchInput")?.value || "");
    const city = encodeURIComponent($("cityInput")?.value || "");
    const events = await api(`/events?q=${q}&city=${city}`);
    $("eventsGrid").innerHTML = events.length
      ? events
          .map(
            (e) =>
              `<article class="event-card"><div class="event-cover" style="${e.image_url ? `background-image:url('${escapeAttr(e.image_url)}')` : ""}"><span>${escapeHtml(e.category)}</span></div><div class="event-body"><h3>${escapeHtml(e.title)}</h3><div class="event-meta"><span>📅 ${date(e.starts_at)}</span><span>📍 ${escapeHtml(e.venue)} · ${escapeHtml(e.city)}</span><span>Organização: ${escapeHtml(e.organizer_name)}</span></div><div class="event-bottom"><span class="price">${e.starting_price == null ? "Em breve" : "A partir de " + money(e.starting_price)}</span><button class="btn primary" onclick="openEvent(${e.id})">Ver evento</button></div></div></article>`,
          )
          .join("")
      : '<div class="empty">Nenhum evento publicado encontrado. Volte em breve!</div>';
  } catch (e) {
    $("eventsGrid").innerHTML =
      `<div class="empty">${escapeHtml(e.message)}</div>`;
  }
}
function escapeHtml(s = "") {
  return String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function escapeAttr(s = "") {
  return escapeHtml(s).replace(/`/g, "");
}
$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const reg = !$("nameWrap").hidden;
  try {
    const data = await api(reg ? "/auth/register" : "/auth/login", {
      method: "POST",
      body: JSON.stringify({
        name: $("authName").value,
        email: $("authEmail").value,
        password: $("authPassword").value,
      }),
    });
    token = data.token;
    localStorage.setItem("zappticket_token", token);
    currentUser = data.user;
    updateNav();
    closeAuth();
    toast("Bem-vindo(a), " + currentUser.name + "!");
  } catch (err) {
    $("authError").textContent = err.message;
  }
});
async function openEvent(id) {
  try {
    selectedEvent = await api("/events/" + id);
    $("modalContent").innerHTML =
      `<span class="eyebrow">${escapeHtml(selectedEvent.category)}</span><h2>${escapeHtml(selectedEvent.title)}</h2><p>${escapeHtml(selectedEvent.description)}</p><p>📅 ${date(selectedEvent.starts_at)}<br>📍 ${escapeHtml(selectedEvent.venue)}, ${escapeHtml(selectedEvent.city)}${selectedEvent.state ? ", " + escapeHtml(selectedEvent.state) : ""}</p><h3>Escolha seu ingresso</h3>${selectedEvent.ticket_types.length ? selectedEvent.ticket_types.map((t) => `<div class="ticket-option"><div><b>${escapeHtml(t.name)}</b><p>${escapeHtml(t.description || "Ingresso digital com QR Code")} · ${t.available} disponíveis</p><strong class="price">${money(t.price)}</strong></div><button class="btn primary" ${t.available < 1 ? "disabled" : ""} onclick="buyTicket(${t.id},${Number(t.price)})">Comprar</button></div>`).join("") : '<p class="muted">Ingressos ainda não disponíveis.</p>'}`;
    $("modal").hidden = false;
  } catch (e) {
    toast(e.message);
  }
}
async function buyTicket(id, price) {
  if (!currentUser) {
    closeModal();
    openAuth("login");
    toast("Entre ou crie sua conta para comprar.");
    return;
  }
  const qty = Number(prompt("Quantos ingressos deseja comprar? (1 a 10)", "1"));
  if (!Number.isInteger(qty) || qty < 1 || qty > 10) return;
  try {
    const result = await api("/checkout", {
      method: "POST",
      body: JSON.stringify({ ticket_type_id: id, quantity: qty }),
    });
    const confirmed = confirm(
      `Pedido #${result.order.id} criado no valor de ${money(result.order.total)}.\\n\\nDEMONSTRAÇÃO: confirmar pagamento simulado?`,
    );
    if (confirmed) {
      await api("/orders/" + result.order.id + "/pay-demo", { method: "POST" });
      toast("Pagamento demonstrativo confirmado!");
      closeModal();
      loadMyOrders();
    } else {
      toast("Pedido pendente. Você pode consultar em Meus ingressos.");
    }
  } catch (e) {
    toast(e.message);
  }
}
async function loadMyOrders() {
  if (!currentUser) {
    openAuth("login");
    return;
  }
  ["hero", "eventos", "authSection", "panelSection"].forEach(
    (x) => ($(x).hidden = true),
  );
  $("ordersSection").hidden = false;
  try {
    const orders = await api("/orders/mine");
    $("ordersList").innerHTML = orders.length
      ? orders
          .map(
            (o) =>
              `<article class="order-card"><div><b>${escapeHtml(o.event_title)}</b><small>Pedido #${o.id} · ${date(o.created_at)} · ${escapeHtml(o.venue)}, ${escapeHtml(o.city)}</small><p>${money(o.total)} · <b>${o.status === "paid" ? "Pagamento confirmado" : o.status === "pending" ? "Aguardando pagamento" : "Cancelado"}</b></p>${(o.tickets || []).map((t) => `<div class="ticket-mini"><img src="${t.qr_data}" alt="QR Code"><div><b>${escapeHtml(t.ticket_name)}</b><small>${escapeHtml(t.attendee_name)} · ${t.status === "used" ? "Utilizado" : "Válido"}</small><code>${escapeHtml(t.code)}</code></div></div>`).join("")}</div>${o.status === "pending" ? `<button class="btn primary" onclick="payOrder(${o.id})">Pagar (demo)</button>` : ""}</article>`,
          )
          .join("")
      : '<div class="empty">Você ainda não possui ingressos.</div>';
  } catch (e) {
    $("ordersList").textContent = e.message;
  }
  window.scrollTo(0, 0);
}
async function payOrder(id) {
  try {
    await api("/orders/" + id + "/pay-demo", { method: "POST" });
    toast("Pagamento demonstrativo confirmado.");
    loadMyOrders();
  } catch (e) {
    toast(e.message);
  }
}
async function showPanel() {
  if (!currentUser || !["admin", "organizer"].includes(currentUser.role)) {
    openAuth("login");
    return;
  }
  ["hero", "eventos", "authSection", "ordersSection"].forEach(
    (x) => ($(x).hidden = true),
  );
  $("panelSection").hidden = false;
  await refreshPanel();
  window.scrollTo(0, 0);
}
async function refreshPanel() {
  try {
    const [stats, events] = await Promise.all([
      api("/dashboard"),
      api("/manage/events"),
    ]);
    $("stats").innerHTML = [
      ["Eventos", stats.events],
      ["Pedidos pagos", stats.orders],
      ["Faturamento", money(stats.revenue)],
      ["Check-ins", stats.checked_in],
    ]
      .map((x) => `<div class="stat"><b>${x[1]}</b><span>${x[0]}</span></div>`)
      .join("");
    $("eventSelect").innerHTML =
      '<option value="">Selecione um evento</option>' +
      events
        .map((e) => `<option value="${e.id}">${escapeHtml(e.title)}</option>`)
        .join("");
    $("manageEvents").innerHTML = events.length
      ? events
          .map(
            (e) =>
              `<div class="manage-row"><div><b>${escapeHtml(e.title)}</b><small>${date(e.starts_at)} · ${e.status} · ${e.paid_orders} pedidos · ${money(e.revenue)}</small></div><select onchange="changeEventStatus(${e.id},this.value)"><option value="draft" ${e.status === "draft" ? "selected" : ""}>Rascunho</option><option value="published" ${e.status === "published" ? "selected" : ""}>Publicado</option><option value="cancelled" ${e.status === "cancelled" ? "selected" : ""}>Cancelado</option></select></div>`,
          )
          .join("")
      : '<p class="muted">Você ainda não criou eventos.</p>';
  } catch (e) {
    toast(e.message);
  }
}
$("eventForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const body = Object.fromEntries(f.entries());
  body.status = f.has("publish") ? "published" : "draft";
  delete body.publish;
  for (const k of ["starts_at", "ends_at"])
    if (body[k]) body[k] = new Date(body[k]).toISOString();
    else body[k] = null;
  try {
    const ev = await api("/events", {
      method: "POST",
      body: JSON.stringify(body),
    });
    $("eventMessage").textContent =
      "Evento criado! Agora adicione um lote de ingressos.";
    e.target.reset();
    await refreshPanel();
    $("eventSelect").value = ev.id;
  } catch (err) {
    $("eventMessage").textContent = err.message;
  }
});
$("ticketForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target).entries());
  try {
    await api(`/events/${f.event_id}/tickets`, {
      method: "POST",
      body: JSON.stringify({
        name: f.name,
        description: f.description,
        price: Number(f.price),
        quantity_total: Number(f.quantity_total),
      }),
    });
    $("ticketMessage").textContent = "Lote criado com sucesso.";
    e.target.reset();
  } catch (err) {
    $("ticketMessage").textContent = err.message;
  }
});
async function changeEventStatus(id, status) {
  try {
    await api("/events/" + id + "/status", {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    toast("Status do evento atualizado.");
    await refreshPanel();
  } catch (e) {
    toast(e.message);
    refreshPanel();
  }
}
$("checkinForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = new FormData(e.target).get("code").trim();
  try {
    const r = await api("/checkin/" + encodeURIComponent(code), {
      method: "POST",
    });
    $("checkinMessage").textContent =
      `✓ ${r.message} Ingresso: ${r.ticket.attendee_name}`;
    $("checkinMessage").style.color = "#13864c";
    e.target.reset();
  } catch (err) {
    $("checkinMessage").textContent = err.message;
    $("checkinMessage").style.color = "#bd3445";
  }
});
boot();
