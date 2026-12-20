(() => {
  "use strict";

  const DEFAULT_COORDS = { lat: -6.175392, lng: 106.827153 };
  const STORAGE_PHOTOS_KEY = "iforte_site_photos_v1";
  const STORAGE_DRIVE_KEY = "iforte_drive_config_v1";
  const STORAGE_SITES_CACHE_KEY = "iforte_siteapk_cache_v1";
  const STORAGE_PATROL_OVERRIDES_KEY = "iforte_patrol_overrides_v1";

  const SHEET_SITES_URL =
    "https://script.google.com/macros/s/AKfycbyxat3p7Dm6a0tPHVZIYTdd_ZdOQ2be7D95Cfl_KZXO7fr3MFqzt_8X2Ar8OQogQ-dbuA/exec?action=sites";

  const state = {
    activeTab: "beranda",
    dbPage: 1,
    dbPageSize: 150,
    searchQuery: "",
    selectedArea: "Semua",
    selectedTenant: "Semua",
    selectedRadiusKm: "all",
    radiusPanelOpen: false,
    editingPatrolInline: false,
    mapMode: "standard",
    originMode: "gps",
    anchorSiteUid: null,
    userPos: { ...DEFAULT_COORDS },
    gpsActive: false,
    selectedSiteUid: null,
    sites: [],
    filteredSites: [],
    lastSync: null,
    syncSource: "fallback",
    savedPhotos: loadSavedPhotos(),
    patrolOverrides: loadPatrolOverrides(),
    driveConfig: loadDriveConfig(),
    googleAccessToken: null
  };

  let map;
  let baseLayers = {};
  let trafficLayerGroup;
  let clusterGroup;
  let userMarker;
  let anchorMarker = null;
  let radiusCircle;
  let routeLayer = null;
  let routeRequestSeq = 0;
  const markersBySiteUid = new Map();

  const el = {
    statusTime: document.getElementById("statusTime"),
    gpsStatusPill: document.getElementById("gpsStatusPill"),
    gpsDot: document.getElementById("gpsDot"),
    gpsStatusText: document.getElementById("gpsStatusText"),
    driveStatusDot: document.getElementById("driveStatusDot"),
    btnDriveSettings: document.getElementById("btnDriveSettings"),

    originBanner: document.getElementById("originBanner"),
    originBannerText: document.getElementById("originBannerText"),
    btnResetOrigin: document.getElementById("btnResetOrigin"),

    searchForm: document.getElementById("searchForm"),
    searchInput: document.getElementById("searchInput"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    btnOkSearch: document.getElementById("btnOkSearch"),
    searchSuggestions: document.getElementById("searchSuggestions"),

    tenantFilterList: document.getElementById("tenantFilterList"),
    areaFilterList: document.getElementById("areaFilterList"),

    resultCounterBadge: document.getElementById("resultCounterBadge"),
    resultCountText: document.getElementById("resultCountText"),
    radiusFilterGroup: document.getElementById("radiusFilterGroup"),
    radiusResultsPanel: document.getElementById("radiusResultsPanel"),
    btnLayerMenu: document.getElementById("btnLayerMenu"),
    layerPopover: document.getElementById("layerPopover"),
    btnLocateMe: document.getElementById("btnLocateMe"),
    trafficLegend: document.getElementById("trafficLegend"),

    pinSummaryCard: document.getElementById("pinSummaryCard"),
    btnClosePinCard: document.getElementById("btnClosePinCard"),
    pinCardTenant: document.getElementById("pinCardTenant"),
    pinCardDistance: document.getElementById("pinCardDistance"),
    pinCardArea: document.getElementById("pinCardArea"),
    pinCardName: document.getElementById("pinCardName"),
    pinCardCoords: document.getElementById("pinCardCoords"),
    pinCardRouteBtn: document.getElementById("pinCardRouteBtn"),
    pinCardDetailBtn: document.getElementById("pinCardDetailBtn"),
    pinCardOriginBtn: document.getElementById("pinCardOriginBtn"),

    bottomSheet: document.getElementById("bottomSheet"),
    sheetHandle: document.getElementById("sheetHandle"),
    sheetToggleLabel: document.getElementById("sheetToggleLabel"),
    sheetSubtitle: document.getElementById("sheetSubtitle"),
    siteListContainer: document.getElementById("siteListContainer"),

    databaseView: document.getElementById("databaseView"),
    dbSummaryText: document.getElementById("dbSummaryText"),
    btnDbSync: document.getElementById("btnDbSync"),
    dbSearchInput: document.getElementById("dbSearchInput"),
    dbTenantSelect: document.getElementById("dbTenantSelect"),
    dbListContainer: document.getElementById("dbListContainer"),

    detailPage: document.getElementById("detailPage"),
    btnDetailBack: document.getElementById("btnDetailBack"),
    detailTopRouteBtn: document.getElementById("detailTopRouteBtn"),
    detailBadgesRow: document.getElementById("detailBadgesRow"),
    detailSiteName: document.getElementById("detailSiteName"),
    detailSiteId: document.getElementById("detailSiteId"),
    detailProtelindoId: document.getElementById("detailProtelindoId"),
    copySiteIdBtn: document.getElementById("copySiteIdBtn"),
    copyProtelindoBtn: document.getElementById("copyProtelindoBtn"),
    detailDistance: document.getElementById("detailDistance"),
    detailGmapsBtn: document.getElementById("detailGmapsBtn"),
    detailTechGrid: document.getElementById("detailTechGrid"),
    detailAccessList: document.getElementById("detailAccessList"),
    detailContactActions: document.getElementById("detailContactActions"),

    detailDrivePill: document.getElementById("detailDrivePill"),
    photoFileInput: document.getElementById("photoFileInput"),
    photoCategorySelect: document.getElementById("photoCategorySelect"),
    btnAddPhoto: document.getElementById("btnAddPhoto"),
    driveTargetHint: document.getElementById("driveTargetHint"),
    photoGalleryGrid: document.getElementById("photoGalleryGrid"),

    driveModal: document.getElementById("driveModal"),
    btnCloseDriveModal: document.getElementById("btnCloseDriveModal"),
    driveFolderNameInput: document.getElementById("driveFolderNameInput"),
    driveFolderIdInput: document.getElementById("driveFolderIdInput"),
    driveClientIdInput: document.getElementById("driveClientIdInput"),
    btnConnectGoogleAuth: document.getElementById("btnConnectGoogleAuth"),
    btnSaveDriveConfig: document.getElementById("btnSaveDriveConfig"),

    photoLightbox: document.getElementById("photoLightbox"),
    btnCloseLightbox: document.getElementById("btnCloseLightbox"),
    lightboxImg: document.getElementById("lightboxImg"),
    lightboxCaption: document.getElementById("lightboxCaption"),
    toastBanner: document.getElementById("toastBanner")
  };

  function cleanText(val, fallback = "-") {
    if (val == null) return fallback;
    const cleaned = String(val)
      .replace(/\r\n/g, "\n")
      .replace(/\t+/g, " ")
      .replace(/ *\n+ */g, " • ")
      .replace(/\s{2,}/g, " ")
      .trim();
    return cleaned || fallback;
  }

  function escapeHtml(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toFiniteNumber(val) {
    if (typeof val === "number") return Number.isFinite(val) ? val : null;
    if (val == null || val === "") return null;
    const n = parseFloat(String(val).replace(",", ".").trim());
    return Number.isFinite(n) ? n : null;
  }

  function parseTenantList(rawTenant) {
    return String(rawTenant || "")
      .split(/[,;|\r\n]+/)
      .map((t) => t.replace(/\t+/g, " ").trim().toUpperCase())
      .filter((t) => t && t !== "-");
  }

  function normalizeTenantFilterKey(rawTenant) {
    const cleaned = cleanText(rawTenant, "").toUpperCase();
    if (!cleaned) return "Naked Tower";
    if (cleaned.includes("TSEL") || cleaned.includes("TELKOMSEL")) return "TSEL";
    if (cleaned.includes("XL")) return "XL";
    if (cleaned.includes("IOH") || cleaned.includes("INDOSAT")) return "IOH";
    if (cleaned.includes("NAKED")) return "Naked Tower";
    const list = parseTenantList(cleaned);
    return list[0] || cleaned;
  }

  function inferArea(row) {
    if (row.area && row.area !== "-") return cleanText(row.area);
    const text = `${row.site_name || ""} ${row.pic_area || ""} ${row.prt_id || ""}`.toUpperCase();
    if (text.includes("BEKASI") || text.includes("-BKS-")) return "Bekasi";
    if (text.includes("DEPOK")) return "Depok";
    if (text.includes("TANGERANG") || text.includes("SERPONG") || text.includes("BTN")) return "Tangerang";
    if (text.includes("BOGOR")) return "Bogor";
    if (text.includes("BDG") || text.includes("BANDUNG")) return "Bandung";
    if (text.includes("JAKUT") || text.includes("JAKU") || text.includes("JAKARTA UTARA")) return "Jakarta Utara";
    if (text.includes("JAKPUS") || text.includes("JAKP") || text.includes("JAKARTA PUSAT")) return "Jakarta Pusat";
    if (text.includes("JAKBAR") || text.includes("JAKB") || text.includes("JAKARTA BARAT")) return "Jakarta Barat";
    if (text.includes("JAKSEL") || text.includes("JAKS") || text.includes("JAKARTA SELATAN")) return "Jakarta Selatan";
    return "Jabodetabek";
  }

  function mapSheetRowToSite(row, idx = 0) {
    const no = cleanText(row.no ?? row.No, String(idx + 1));
    const protelindoSiteId = cleanText(row.prt_id ?? row.protelindoSiteId, "-");
    const siteId = cleanText(row.site_id ?? row.siteId, "-");
    const siteName = cleanText(row.site_name ?? row.siteName, "Tanpa Nama");
    const nameTenant = cleanText(row.nama_tenant ?? row.nameTenant, "-");
    const rawTenant = cleanText(row.tenant ?? row.Tenant, "-");
    const tenantList = parseTenantList(rawTenant);
    const tenant = normalizeTenantFilterKey(rawTenant);

    const lat = toFiniteNumber(row.lat ?? row.latitude);
    const lng = toFiniteNumber(row.lng ?? row.longitude);
    const uid = `${no}-${siteId !== "-" ? siteId : "NOID"}-${protelindoSiteId !== "-" ? protelindoSiteId : "NOPRT"}-${idx}`;

    return {
      uid,
      no,
      siteId,
      protelindoSiteId,
      siteName,
      nameTenant,
      tenant,
      tenantRaw: rawTenant,
      tenantList,
      latitude: lat,
      longitude: lng,
      area: inferArea(row),
      provinsi: cleanText(row.provinsi, "DKI Jakarta / Jawa Barat"),
      alamat: cleanText(row.alamat, siteName),
      planPm: cleanText(row.plan_pm ?? row.planPm, "-"),
      kodePadlock: cleanText(row.kode_padlock ?? row.kodePadlock, "-"),
      typeTower: cleanText(row.tower_type ?? row.typeTower, "-"),
      picArea: cleanText(row.pic_area ?? row.picArea, "-"),
      timPatrol: cleanText(row.tim_patrol ?? row.timPatrol, "-"),
      totalHeight: cleanText(row.total_height ?? row.totalHeight, "-"),
      statusPerkuatan: cleanText(row.status_perkuatan ?? row.statusPerkuatan, "-"),
      siteType: cleanText(row.site_type ?? row.siteType, "-"),
      jamAkses: cleanText(row.jamAkses ?? row.jam_akses, "08:00 - 17:00 WIB"),
      jenisKunci: cleanText(row.jenisKunci ?? row.jenis_kunci, row.kode_padlock || "-"),
      picLokal: cleanText(row.picLokal ?? row.pic_lokal, row.pic_area || "-"),
      noTelpPic: cleanText(row.noTelpPic ?? row.no_telp_pic, ""),
      photos: Array.isArray(row.photos) ? row.photos : []
    };
  }

  function loadPatrolOverrides() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_PATROL_OVERRIDES_KEY) || "{}") || {};
    } catch {
      return {};
    }
  }

  function persistPatrolOverrides() {
    try {
      localStorage.setItem(STORAGE_PATROL_OVERRIDES_KEY, JSON.stringify(state.patrolOverrides));
    } catch (_) {}
  }

  function getPatrolOverrideKey(site) {
    return site.siteId && site.siteId !== "-" ? site.siteId : site.uid;
  }

  function applyPatrolOverrideToSite(site) {
    const key = getPatrolOverrideKey(site);
    const saved = state.patrolOverrides[key] ?? state.patrolOverrides[site.uid];
    if (saved == null) return site;
    return { ...site, timPatrol: saved };
  }

  function getSheetActionUrl() {
    return SHEET_SITES_URL.replace(/([?&])action=sites(&|$)/, (_, p1, p2) => (p2 ? p1 : "")).replace(/[?&]$/, "");
  }

  async function syncPatrolToSheet(site, timPatrol) {
    const res = await fetch(getSheetActionUrl(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "update_site_contact",
        site_id: site.siteId,
        prt_id: site.protelindoSiteId,
        site_name: site.siteName,
        timPatrol
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || data.ok !== true) throw new Error(data?.error || "Gagal update sheet siteapk");
    return data;
  }

  async function commitPatrolInlineEdit(newValue) {
    const site = state.sites.find((s) => s.uid === state.selectedSiteUid);
    if (!site) return;

    const timPatrol = cleanText(newValue, "-");
    const key = getPatrolOverrideKey(site);

    state.editingPatrolInline = false;
    state.patrolOverrides[key] = timPatrol;
    persistPatrolOverrides();

    const idx = state.sites.findIndex((s) => s.uid === site.uid);
    if (idx !== -1) state.sites[idx] = { ...state.sites[idx], timPatrol };

    let synced = false;
    try {
      await syncPatrolToSheet(site, timPatrol);
      synced = true;
    } catch (err) {
      console.warn("Gagal sinkron tim patroli ke sheet siteapk:", err);
    }

    openDetailPage(site.uid, { preserveInlineState: false });
    showToast(synced ? "Tim Patroli sinkron ke sheet siteapk" : "Tim Patroli tersimpan lokal");
  }

  function loadCachedSites() {
    try {
      const raw = localStorage.getItem(STORAGE_SITES_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.data) || !parsed.data.length) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async function fetchSitesFromSheet() {
    const res = await fetch(SHEET_SITES_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const rows = Array.isArray(json) ? json : Array.isArray(json.data) ? json.data : [];
    const mapped = rows.map(mapSheetRowToSite).filter((s) => s.latitude !== null && s.longitude !== null);
    const updatedAt = json.updatedAt || new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_SITES_CACHE_KEY, JSON.stringify({ updatedAt, data: mapped }));
    } catch (_) {}
    return { sites: mapped, updatedAt };
  }

  async function loadSitesData() {
    const fallback = Array.isArray(window.SITE_DATABASE) ? window.SITE_DATABASE.map(mapSheetRowToSite) : [];
    state.sites = fallback;
    state.syncSource = "fallback";

    const cached = loadCachedSites();
    if (cached) {
      state.sites = cached.data;
      state.lastSync = cached.updatedAt || null;
      state.syncSource = "cache";
    }

    try {
      const fresh = await fetchSitesFromSheet();
      if (fresh.sites.length > 0) {
        state.sites = fresh.sites;
        state.lastSync = fresh.updatedAt;
        state.syncSource = "sheet";
      }
    } catch (err) {
      console.warn("Gagal memuat sheet siteapk, memakai cache/fallback:", err);
    }

    state.sites = state.sites.map(applyPatrolOverrideToSite);
  }

  function getActiveOrigin() {
    if (state.originMode === "site" && state.anchorSiteUid) {
      const anchor = state.sites.find((s) => s.uid === state.anchorSiteUid);
      if (anchor && anchor.latitude !== null && anchor.longitude !== null) {
        return {
          mode: "site",
          lat: anchor.latitude,
          lng: anchor.longitude,
          label: `${anchor.siteName} (${anchor.siteId})`,
          siteUid: anchor.uid
        };
      }
    }
    return {
      mode: "gps",
      lat: state.userPos.lat,
      lng: state.userPos.lng,
      label: state.gpsActive ? "GPS Aktif" : "GPS Default",
      siteUid: null
    };
  }

  function syncAnchorMarker() {
    if (!map) return;
    const origin = getActiveOrigin();

    if (origin.mode !== "site") {
      if (anchorMarker) {
        map.removeLayer(anchorMarker);
        anchorMarker = null;
      }
      return;
    }

    const icon = L.divIcon({
      className: "",
      html: `<div class="anchor-site-marker" title="Titik Acuan: ${escapeHtml(origin.label)}"></div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10]
    });

    if (!anchorMarker) {
      anchorMarker = L.marker([origin.lat, origin.lng], { icon, zIndexOffset: 1100 }).addTo(map);
    } else {
      anchorMarker.setLatLng([origin.lat, origin.lng]);
      anchorMarker.setIcon(icon);
    }
  }

  function updateOriginBannerUI() {
    const origin = getActiveOrigin();
    syncAnchorMarker();
    if (!el.originBanner || !el.originBannerText) return;
    if (origin.mode === "site") {
      el.originBannerText.textContent = `Acuan: ${origin.label}`;
      el.originBanner.classList.remove("hidden");
    } else {
      el.originBanner.classList.add("hidden");
    }
  }

  function setSiteAsOrigin(siteUid) {
    const site = state.sites.find((s) => s.uid === siteUid);
    if (!site || site.latitude === null || site.longitude === null) return;

    state.originMode = "site";
    state.anchorSiteUid = site.uid;
    state.searchQuery = "";
    if (el.searchInput) el.searchInput.value = "";
    el.clearSearchBtn?.classList.add("hidden");
    el.pinSummaryCard?.classList.add("hidden");
    clearInAppRoute();

    updateOriginBannerUI();
    drawRadiusCircle();
    applyFiltersAndRender(false);
    renderRadiusResultsPanel(true);
    map.flyTo([site.latitude, site.longitude], 14, { duration: 0.55 });
    showToast(`Acuan dipindah ke ${site.siteName}`);
  }

  function resetOriginToGps() {
    state.originMode = "gps";
    state.anchorSiteUid = null;
    clearInAppRoute();
    updateOriginBannerUI();
    drawRadiusCircle();
    applyFiltersAndRender(false);
    renderRadiusResultsPanel(false);
    map.flyTo([state.userPos.lat, state.userPos.lng], 13, { duration: 0.55 });
    showToast("Acuan kembali ke GPS");
  }

  async function init() {
    state.selectedArea = "Semua";
    state.radiusPanelOpen = false;
    state.editingPatrolInline = false;
    updateStatusClock();
    setInterval(updateStatusClock, 30000);
    initMap();
    bindEvents();
    updateDriveStatusUI();
    updateOriginBannerUI();

    await loadSitesData();
    renderFilterChips();
    detectUserLocation(true);
    applyFiltersAndRender(false);

    if (state.activeTab === "database") {
      renderDatabaseView();
    }
  }

  function updateStatusClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    if (el.statusTime) el.statusTime.textContent = `${hh}:${mm}`;
  }

  function switchTab(tab) {
    state.activeTab = tab;
    const isDatabase = tab === "database";
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    el.databaseView?.classList.toggle("hidden", !isDatabase);
    if (isDatabase) {
      renderDatabaseView();
    } else if (map) {
      setTimeout(() => map.invalidateSize(), 100);
    }
  }

  function clearInAppRoute() {
    routeRequestSeq += 1;
    if (routeLayer && map) {
      map.removeLayer(routeLayer);
      routeLayer = null;
    }
  }

  async function drawInAppRoute(destLat, destLng, siteName = "Site") {
    if (!map) return;
    clearInAppRoute();
    const reqId = routeRequestSeq;
    showToast(`Mencari jalur ke ${siteName}...`);

    const origin = getActiveOrigin();
    const startLat = origin.lat;
    const startLng = origin.lng;
    const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${destLng},${destLat}?overview=full&geometries=geojson`;

    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (reqId !== routeRequestSeq) return;
      if (!data.routes || !data.routes.length) throw new Error("Rute tidak ditemukan");

      const route = data.routes[0];
      const coords = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);

      routeLayer = L.polyline(coords, {
        color: "#2563eb",
        weight: 5,
        opacity: 0.9,
        lineJoin: "round",
        lineCap: "round"
      }).addTo(map);

      map.fitBounds(routeLayer.getBounds(), { padding: [54, 145], maxZoom: 16 });

      const distKm = (route.distance / 1000).toFixed(2);
      const durMin = Math.max(1, Math.round(route.duration / 60));
      showToast(`Rute ke ${siteName}: ${distKm} km • ±${durMin} mnt`);
    } catch (_) {
      if (reqId !== routeRequestSeq) return;
      routeLayer = L.polyline(
        [
          [startLat, startLng],
          [destLat, destLng]
        ],
        { color: "#ff7722", weight: 4, dashArray: "6 8" }
      ).addTo(map);
      map.fitBounds(routeLayer.getBounds(), { padding: [54, 145], maxZoom: 16 });
      showToast("Jalur jalan raya belum tersedia, menampilkan garis lurus");
    }
  }

  function hideSitePanelsOnRadiusChange() {
    state.radiusPanelOpen = false;
    clearInAppRoute();
    closeDetailPage();
    el.pinSummaryCard?.classList.add("hidden");
    if (el.radiusResultsPanel) {
      el.radiusResultsPanel.classList.add("hidden");
      el.radiusResultsPanel.innerHTML = "";
    }
  }

  function getFilteredDatabaseRows() {
    const q = (el.dbSearchInput?.value || "").trim().toLowerCase();
    const tenant = el.dbTenantSelect?.value || "Semua";
    return state.sites.filter((site) => {
      if (!siteMatchesTenant(site, tenant)) return false;
      if (!q) return true;
      const hay = [site.no, site.siteId, site.protelindoSiteId, site.siteName, site.tenantRaw, site.siteType, site.area]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderDatabaseView() {
    if (!el.dbListContainer) return;
    const rows = getFilteredDatabaseRows();
    const pageSize = state.dbPageSize || 150;
    const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
    state.dbPage = Math.min(Math.max(1, state.dbPage), totalPages);

    const startIdx = (state.dbPage - 1) * pageSize;
    const endIdx = Math.min(rows.length, startIdx + pageSize);
    const visibleRows = rows.slice(startIdx, endIdx);

    if (el.dbSummaryText) {
      const syncLabel = state.lastSync ? ` • Sync: ${state.syncSource}` : "";
      const rangeLabel = rows.length > 0 ? ` • Tampil ${startIdx + 1}-${endIdx}` : "";
      el.dbSummaryText.textContent = `${rows.length} dari ${state.sites.length} site${rangeLabel}${syncLabel}`;
    }

    if (rows.length === 0) {
      el.dbListContainer.innerHTML = `<div class="empty-state-box">Tidak ada data cocok.</div>`;
      return;
    }

    const cardsHtml = visibleRows
      .map(
        (site) => `
        <article class="db-row-card">
          <div class="db-row-top">
            <span>No: <strong>${escapeHtml(site.no)}</strong> • ${escapeHtml(site.tenantRaw)}</span>
            <span>${escapeHtml(site.siteType)}</span>
          </div>
          <div class="db-row-title">${escapeHtml(site.siteName)}</div>
          <div class="db-row-top">
            <span>ID: ${escapeHtml(site.siteId)}</span>
            <span>PRT: ${escapeHtml(site.protelindoSiteId)}</span>
          </div>
          <div class="db-row-actions">
            <button type="button" class="mini-btn-detail" data-db-detail="${site.uid}">Detail</button>
            <button type="button" class="mini-btn-route" data-db-map="${site.uid}">Lihat di Peta</button>
            <button type="button" class="mini-btn-route" data-db-origin="${site.uid}">Jadikan Acuan</button>
          </div>
        </article>
      `
      )
      .join("");

    const pagerHtml =
      rows.length > pageSize
        ? `
        <div class="db-pagination">
          <button type="button" id="btnDbPrev" class="db-page-btn" ${state.dbPage <= 1 ? "disabled" : ""}>← Sebelum</button>
          <span class="db-page-info">Hal ${state.dbPage} / ${totalPages}</span>
          <button type="button" id="btnDbNext" class="db-page-btn" ${state.dbPage >= totalPages ? "disabled" : ""}>Sesudah →</button>
        </div>
      `
        : "";

    el.dbListContainer.innerHTML = cardsHtml + pagerHtml;
  }

  function initMap() {
    map = L.map("map", { zoomControl: false, attributionControl: false }).setView(
      [state.userPos.lat, state.userPos.lng],
      12
    );

    baseLayers.standard = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 });
    baseLayers.satellite = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19 }
    );

    baseLayers.standard.on("tileerror", () => {
      if (state.mapMode === "standard" && !map.hasLayer(baseLayers.satellite)) {
        map.removeLayer(baseLayers.standard);
        baseLayers.satellite.addTo(map);
      }
    });
    baseLayers.standard.addTo(map);

    trafficLayerGroup = L.layerGroup();
    if (Array.isArray(window.JABODETABEK_TRAFFIC_SEGMENTS)) {
      JABODETABEK_TRAFFIC_SEGMENTS.forEach((seg) => {
        const line = L.polyline(seg.coords, { color: seg.color, weight: 6, opacity: 0.85, lineCap: "round" });
        line.bindTooltip(`${seg.name} (${seg.status.toUpperCase()})`, { sticky: true });
        line.addTo(trafficLayerGroup);
      });
    }

    clusterGroup = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, spiderfyOnMaxZoom: true });
    map.addLayer(clusterGroup);

    const userIcon = L.divIcon({
      className: "",
      html: `<div class="user-gps-marker" title="Lokasi Anda"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9]
    });
    userMarker = L.marker([state.userPos.lat, state.userPos.lng], { icon: userIcon, zIndexOffset: 1000 }).addTo(map);

    map.on("click", () => {
      el.layerPopover?.classList.add("hidden");
      el.searchSuggestions?.classList.add("hidden");
    });
  }

  function setMapLayer(mode) {
    state.mapMode = mode;
    Object.values(baseLayers).forEach((layer) => {
      if (map.hasLayer(layer)) map.removeLayer(layer);
    });
    if (map.hasLayer(trafficLayerGroup)) map.removeLayer(trafficLayerGroup);

    if (mode === "satellite") {
      baseLayers.satellite.addTo(map);
      el.trafficLegend?.classList.add("hidden");
    } else if (mode === "traffic") {
      baseLayers.standard.addTo(map);
      trafficLayerGroup.addTo(map);
      el.trafficLegend?.classList.remove("hidden");
    } else {
      baseLayers.standard.addTo(map);
      el.trafficLegend?.classList.add("hidden");
    }

    document.querySelectorAll(".layer-option").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.layer === mode);
    });
    el.layerPopover?.classList.add("hidden");
    showToast(`Mode peta: ${mode === "standard" ? "Standar" : mode === "satellite" ? "Satelit" : "Lalu Lintas"}`);
  }

  function detectUserLocation(silent = false) {
    if (!navigator.geolocation) {
      setFallbackGps("GPS tidak didukung (Default Monas)");
      return;
    }
    if (el.gpsStatusText) el.gpsStatusText.textContent = "Mendeteksi GPS...";
    el.gpsDot?.classList.add("warning");

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        state.userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        state.gpsActive = true;
        el.gpsDot?.classList.remove("warning");
        if (el.gpsStatusText) {
          el.gpsStatusText.textContent = `GPS Aktif (${state.userPos.lat.toFixed(4)}, ${state.userPos.lng.toFixed(4)})`;
        }
        updateUserMapPosition(state.originMode === "gps");
        applyFiltersAndRender(false);
        renderRadiusResultsPanel(false);
        if (!silent) showToast("Lokasi GPS berhasil diperbarui");
      },
      () => {
        setFallbackGps("Mode Simulasi (Area Monas, Jakpus)");
        if (!silent) showToast("Izin GPS ditolak, memakai lokasi default Jakarta Pusat");
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 15000 }
    );
  }

  function setFallbackGps(msg) {
    state.userPos = { ...DEFAULT_COORDS };
    state.gpsActive = false;
    el.gpsDot?.classList.add("warning");
    if (el.gpsStatusText) el.gpsStatusText.textContent = msg;
    updateUserMapPosition(false);
    applyFiltersAndRender(false);
    renderRadiusResultsPanel(false);
  }

  function updateUserMapPosition(panToUser) {
    if (!userMarker) return;
    userMarker.setLatLng([state.userPos.lat, state.userPos.lng]);
    drawRadiusCircle();
    if (panToUser && state.originMode === "gps") {
      map.flyTo([state.userPos.lat, state.userPos.lng], 13, { duration: 0.7 });
    }
  }

  function drawRadiusCircle() {
    if (radiusCircle) {
      map.removeLayer(radiusCircle);
      radiusCircle = null;
    }
    if (state.selectedRadiusKm === "all") return;
    const origin = getActiveOrigin();
    radiusCircle = L.circle([origin.lat, origin.lng], {
      radius: Number(state.selectedRadiusKm) * 1000,
      color: origin.mode === "site" ? "#0f172a" : "#FF7722",
      weight: 2,
      dashArray: "6 6",
      fillColor: origin.mode === "site" ? "#334155" : "#FF9E5E",
      fillOpacity: 0.12
    }).addTo(map);
  }

  function calcDistanceKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDistance(km) {
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(2)} km`;
  }

  function isIosDevice() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  }

  function isAndroidDevice() {
    return /Android/i.test(navigator.userAgent);
  }

  function getGoogleMapsWebFallbackUrl(lat, lng) {
    const origin = getActiveOrigin();
    const params = new URLSearchParams({ api: "1", destination: `${lat},${lng}` });
    if (origin.mode === "site" || state.gpsActive) {
      params.set("origin", `${origin.lat},${origin.lng}`);
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  function getGoogleMapsRouteUrl(lat, lng) {
    const origin = getActiveOrigin();
    const dest = `${lat},${lng}`;
    const originStr = origin.mode === "site" || state.gpsActive ? `${origin.lat},${origin.lng}` : "";
    if (isIosDevice()) {
      return originStr
        ? `comgooglemaps://?saddr=${encodeURIComponent(originStr)}&daddr=${encodeURIComponent(dest)}&directionsmode=driving`
        : `comgooglemaps://?daddr=${encodeURIComponent(dest)}&directionsmode=driving`;
    }
    if (isAndroidDevice()) {
      return `google.navigation:q=${encodeURIComponent(dest)}&mode=d`;
    }
    return getGoogleMapsWebFallbackUrl(lat, lng);
  }

  function openExternalRoute(lat, lng) {
    const appUrl = getGoogleMapsRouteUrl(lat, lng);
    const webUrl = getGoogleMapsWebFallbackUrl(lat, lng);
    if (!isIosDevice() && !isAndroidDevice()) {
      window.open(webUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const start = Date.now();
    window.location.href = appUrl;
    setTimeout(() => {
      if (Date.now() - start < 1800 && document.visibilityState === "visible") {
        if (isAndroidDevice()) {
          window.location.href = `intent://maps.google.com/maps?daddr=${lat},${lng}&directionsmode=driving#Intent;scheme=https;package=com.google.android.apps.maps;end`;
        } else {
          window.open(webUrl, "_blank", "noopener,noreferrer");
        }
      }
    }, 1200);
  }

  function siteMatchesTenant(site, tenantId) {
    if (tenantId === "Semua") return true;
    const key = tenantId.toUpperCase();
    return site.tenant === key || site.tenantList.includes(key) || site.tenantRaw.toUpperCase().includes(key);
  }

  function renderFilterChips() {
    const baseFilters = Array.isArray(window.TENANT_FILTERS)
      ? window.TENANT_FILTERS
      : [
          { id: "Semua", label: "Semua Tenant", color: "#FF7722" },
          { id: "TSEL", label: "TSEL", color: "#E11D48" },
          { id: "XL", label: "XL", color: "#10B981" },
          { id: "IOH", label: "IOH", color: "#F59E0B" },
          { id: "Naked Tower", label: "Naked Tower", color: "#6366F1" }
        ];

    if (el.tenantFilterList) {
      el.tenantFilterList.innerHTML = baseFilters
        .map((t) => {
          const count = t.id === "Semua" ? state.sites.length : state.sites.filter((s) => siteMatchesTenant(s, t.id)).length;
          const activeClass = state.selectedTenant === t.id ? "active" : "";
          return `
            <button type="button" class="filter-chip ${activeClass}" data-tenant="${t.id}">
              <span class="chip-dot" style="background:${t.color}"></span>
              <span>${t.label}</span>
              <span class="chip-count">${count}</span>
            </button>
          `;
        })
        .join("");
    }

    if (el.areaFilterList) {
      el.areaFilterList.innerHTML = "";
    }
  }

  function applyFiltersAndRender(fitBoundsAfter = false) {
    state.selectedArea = "Semua";
    const q = state.searchQuery.trim().toLowerCase();
    const origin = getActiveOrigin();

    const enriched = state.sites
      .filter((site) => !(origin.mode === "site" && site.uid === origin.siteUid))
      .map((site) => ({
        ...site,
        distanceKm: calcDistanceKm(origin.lat, origin.lng, site.latitude, site.longitude)
      }));

    let filtered = enriched.filter((site) => {
      if (!siteMatchesTenant(site, state.selectedTenant)) return false;
      if (state.selectedRadiusKm !== "all" && site.distanceKm > Number(state.selectedRadiusKm)) return false;
      if (q) {
        const haystack = [
          site.no,
          site.siteId,
          site.protelindoSiteId,
          site.siteName,
          site.tenantRaw,
          site.nameTenant,
          site.siteType,
          site.area,
          site.alamat,
          site.picArea,
          site.timPatrol
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => a.distanceKm - b.distanceKm);

    if (origin.mode === "site" && !q && state.selectedRadiusKm === "all") {
      filtered = filtered.slice(0, 5);
    }

    state.filteredSites = filtered;

    if (el.resultCountText) {
      el.resultCountText.textContent =
        origin.mode === "site" && !q && state.selectedRadiusKm === "all"
          ? `${filtered.length} Site Terdekat`
          : `${filtered.length} Site Ditemukan`;
    }
    if (el.sheetSubtitle) {
      el.sheetSubtitle.textContent =
        origin.mode === "site"
          ? `Terdekat dari ${origin.label}`
          : state.selectedRadiusKm === "all"
            ? "Diurutkan dari lokasi terdekat Anda"
            : `Dalam radius ${state.selectedRadiusKm} km dari Anda`;
    }

    renderMapMarkers(filtered, fitBoundsAfter);
  }

  function getTenantStyle(tenant) {
    switch (tenant) {
      case "TSEL":
        return { badgeClass: "badge-tsel", pinClass: "pin-tsel", short: "T" };
      case "XL":
        return { badgeClass: "badge-xl", pinClass: "pin-xl", short: "X" };
      case "IOH":
        return { badgeClass: "badge-ioh", pinClass: "pin-ioh", short: "I" };
      default:
        return { badgeClass: "badge-naked", pinClass: "pin-naked", short: "N" };
    }
  }

  function renderMapMarkers(sites, fitBoundsAfter) {
    clusterGroup.clearLayers();
    markersBySiteUid.clear();
    const latLngs = [];

    sites.forEach((site) => {
      const style = getTenantStyle(site.tenant);
      const icon = L.divIcon({
        className: "custom-site-pin",
        html: `<div class="pin-bubble ${style.pinClass}"><span class="pin-bubble-inner">${style.short}</span></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 28]
      });

      const marker = L.marker([site.latitude, site.longitude], { icon });
      marker.on("click", () => selectSite(site.uid, false));
      clusterGroup.addLayer(marker);
      markersBySiteUid.set(site.uid, marker);
      latLngs.push([site.latitude, site.longitude]);
    });

    if (fitBoundsAfter && latLngs.length > 0) {
      map.fitBounds(L.latLngBounds(latLngs), { padding: [46, 46], maxZoom: 15 });
    }
  }

  function renderRadiusResultsPanel(forceShow = false) {
    if (!el.radiusResultsPanel) return;

    if (!forceShow && !state.radiusPanelOpen) {
      el.radiusResultsPanel.classList.add("hidden");
      el.radiusResultsPanel.innerHTML = "";
      return;
    }

    const origin = getActiveOrigin();
    const isRadiusActive = state.selectedRadiusKm !== "all";
    const rows = state.filteredSites;
    const queryLabel = state.searchQuery.trim() ? `"${state.searchQuery.trim()}"` : "";
    const radiusLabel = isRadiusActive ? `Radius ${state.selectedRadiusKm} km` : origin.mode === "site" ? "Top 5 Terdekat" : "Semua Radius";
    const originLabel = origin.mode === "site" ? `Acuan: ${origin.label}` : "";
    const labelRadius = [originLabel, queryLabel, radiusLabel].filter(Boolean).join(" • ");

    if (!rows.length) {
      el.radiusResultsPanel.innerHTML = `
        <div class="radius-panel-head">
          <span>${escapeHtml(labelRadius)} • 0 site ditemukan</span>
          <button type="button" class="radius-panel-close" id="btnCloseRadiusPanel">Tutup</button>
        </div>
        <div class="empty-state-box">Tidak ada site dalam kriteria ini.</div>
      `;
      el.radiusResultsPanel.classList.remove("hidden");
      return;
    }

    const headHtml = `
      <div class="radius-panel-head">
        <span>${escapeHtml(labelRadius)} • ${rows.length} site</span>
        <button type="button" class="radius-panel-close" id="btnCloseRadiusPanel">Tutup</button>
      </div>
    `;

    const cardsHtml = rows
      .map((site) => {
        const distText = Number.isFinite(site.distanceKm) ? formatDistance(site.distanceKm) : "-";
        return `
          <article class="radius-site-card">
            <div class="db-row-top">
              <span>No: <strong>${escapeHtml(site.no)}</strong> • ${escapeHtml(site.tenantRaw)}</span>
              <span>${escapeHtml(distText)}</span>
            </div>
            <div class="db-row-title">${escapeHtml(site.siteName)}</div>
            <div class="db-row-top">
              <span>ID: ${escapeHtml(site.siteId)}</span>
              <span>PRT: ${escapeHtml(site.protelindoSiteId)}</span>
            </div>
            <div class="db-row-top">
              <span>Tipe: ${escapeHtml(site.siteType)}</span>
              <span>${escapeHtml(site.area)}</span>
            </div>
            <div class="db-row-actions">
              <button type="button" class="mini-btn-detail" data-radius-detail="${site.uid}">Detail</button>
              <button type="button" class="mini-btn-route" data-radius-focus="${site.uid}">Fokus Peta</button>
              <button type="button" class="mini-btn-route" data-radius-origin="${site.uid}">Acuan</button>
              <a href="${getGoogleMapsWebFallbackUrl(site.latitude, site.longitude)}" data-radius-route="${site.uid}" class="mini-btn-route">Rute</a>
            </div>
          </article>
        `;
      })
      .join("");

    el.radiusResultsPanel.innerHTML = headHtml + cardsHtml;
    el.radiusResultsPanel.classList.remove("hidden");
  }

  function renderSearchSuggestions(forceOpen = false) {
    if (!el.searchSuggestions || !el.searchInput) return;

    const q = el.searchInput.value.trim().toLowerCase();
    if (!q && !forceOpen) {
      el.searchSuggestions.classList.add("hidden");
      el.searchSuggestions.innerHTML = "";
      return;
    }

    const matches = (q ? state.filteredSites : state.sites).slice(0, 50);
    if (matches.length === 0) {
      el.searchSuggestions.innerHTML = `
        <div class="search-suggestion-item">
          <span class="search-suggestion-meta">Tidak ada site cocok untuk "${escapeHtml(el.searchInput.value)}"</span>
        </div>
      `;
      el.searchSuggestions.classList.remove("hidden");
      return;
    }

    const nameCounts = new Map();
    matches.forEach((s) => {
      const key = String(s.siteName || "").trim().toLowerCase();
      nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
    });

    const headerHtml = `
      <div class="search-suggestions-header">
        <span>${matches.length} site ditemukan — ketuk untuk pilih</span>
        <button type="button" id="btnCloseSuggestions" style="border:0;background:none;color:#e6600d;font-weight:700;cursor:pointer;">Tutup</button>
      </div>
    `;

    const itemsHtml = matches
      .map((site) => {
        const key = String(site.siteName || "").trim().toLowerCase();
        const dupCount = nameCounts.get(key) || 1;
        const activeClass = state.selectedSiteUid === site.uid ? "active" : "";
        const dupBadge = dupCount > 1 ? `<span class="dup-pill">Nama sama (${dupCount})</span>` : "";
        const distText = Number.isFinite(site.distanceKm) ? ` • ${formatDistance(site.distanceKm)}` : "";

        return `
          <button type="button" class="search-suggestion-item ${activeClass}" data-suggest-uid="${site.uid}" role="option">
            <div class="search-suggestion-title">
              <span>${escapeHtml(site.siteName)}</span>
              ${dupBadge}
            </div>
            <div class="search-suggestion-meta">
              ${escapeHtml(site.tenantRaw)} • ID: ${escapeHtml(site.siteId)} • PRT: ${escapeHtml(site.protelindoSiteId)} • ${escapeHtml(site.area)}${distText}
            </div>
          </button>
        `;
      })
      .join("");

    el.searchSuggestions.innerHTML = headerHtml + itemsHtml;
    el.searchSuggestions.classList.remove("hidden");
  }

  function selectSite(siteUid, panMap = true) {
    const site = state.filteredSites.find((s) => s.uid === siteUid) || state.sites.find((s) => s.uid === siteUid);
    if (!site) return;

    const origin = getActiveOrigin();
    const distanceKm = site.distanceKm ?? calcDistanceKm(origin.lat, origin.lng, site.latitude, site.longitude);
    state.selectedSiteUid = site.uid;
    const style = getTenantStyle(site.tenant);

    if (el.pinCardTenant) {
      el.pinCardTenant.className = `tenant-badge ${style.badgeClass}`;
      el.pinCardTenant.textContent = site.tenantRaw;
    }
    if (el.pinCardDistance) el.pinCardDistance.textContent = formatDistance(distanceKm);
    if (el.pinCardArea) el.pinCardArea.textContent = site.area;
    if (el.pinCardName) el.pinCardName.textContent = site.siteName;
    if (el.pinCardCoords) {
      el.pinCardCoords.textContent = `${site.latitude.toFixed(6)}, ${site.longitude.toFixed(6)} (${site.siteId})`;
    }
    if (el.pinCardRouteBtn) {
      el.pinCardRouteBtn.dataset.lat = site.latitude;
      el.pinCardRouteBtn.dataset.lng = site.longitude;
      el.pinCardRouteBtn.dataset.name = site.siteName;
      el.pinCardRouteBtn.href = getGoogleMapsWebFallbackUrl(site.latitude, site.longitude);
    }
    if (el.pinCardDetailBtn) el.pinCardDetailBtn.dataset.siteUid = site.uid;
    if (el.pinCardOriginBtn) {
      el.pinCardOriginBtn.dataset.siteUid = site.uid;
      el.pinCardOriginBtn.textContent = origin.mode === "site" && origin.siteUid === site.uid ? "Acuan Aktif" : "Jadikan Acuan";
    }

    el.pinSummaryCard?.classList.remove("hidden");
    if (panMap) map.flyTo([site.latitude, site.longitude], 15, { duration: 0.55 });
  }

  function openDetailPage(siteUid, options = {}) {
    const rawSite = state.sites.find((s) => s.uid === siteUid);
    if (!rawSite) return;
    const site = applyPatrolOverrideToSite(rawSite);

    if (state.selectedSiteUid !== site.uid || options.preserveInlineState === false) {
      state.editingPatrolInline = false;
    }
    state.selectedSiteUid = site.uid;

    const origin = getActiveOrigin();
    const distanceKm = calcDistanceKm(origin.lat, origin.lng, site.latitude, site.longitude);
    const style = getTenantStyle(site.tenant);
    const webRouteUrl = getGoogleMapsWebFallbackUrl(site.latitude, site.longitude);

    if (el.detailBadgesRow) {
      const typeBadge =
        site.siteType && site.siteType !== "-"
          ? `<span class="area-mini-badge">${escapeHtml(site.siteType)}</span>`
          : "";
      const perkuatanBadge =
        site.statusPerkuatan && site.statusPerkuatan !== "-"
          ? `<span class="area-mini-badge">${escapeHtml(site.statusPerkuatan)}</span>`
          : "";

      el.detailBadgesRow.innerHTML = `
        <span class="tenant-badge ${style.badgeClass}">${escapeHtml(site.tenantRaw)}</span>
        <span class="area-mini-badge badge-area">${escapeHtml(site.area)}</span>
        ${typeBadge}
        ${perkuatanBadge}
      `;
    }

    if (el.detailSiteName) el.detailSiteName.textContent = site.siteName;
    if (el.detailSiteId) el.detailSiteId.textContent = site.siteId;
    if (el.detailProtelindoId) el.detailProtelindoId.textContent = site.protelindoSiteId;
    if (el.detailDistance) {
      el.detailDistance.textContent = `${formatDistance(distanceKm)} dari ${origin.mode === "site" ? origin.label : "posisi Anda"}`;
    }

    [el.detailTopRouteBtn, el.detailGmapsBtn].forEach((btn) => {
      if (!btn) return;
      btn.dataset.lat = site.latitude;
      btn.dataset.lng = site.longitude;
      btn.href = webRouteUrl;
    });

    const techFields = [
      { label: "No", val: site.no },
      { label: "Protelindo Site ID", val: site.protelindoSiteId },
      { label: "Site ID", val: site.siteId },
      { label: "Site Name", val: site.siteName, full: true },
      { label: "Name Tenant", val: site.nameTenant, full: true },
      { label: "Latitude", val: site.latitude.toFixed(6) },
      { label: "Longitude", val: site.longitude.toFixed(6) },
      { label: "Tenant", val: site.tenantRaw },
      { label: "Plan PM", val: site.planPm },
      { label: "Kode Padlock", val: site.kodePadlock },
      { label: "Type Tower", val: site.typeTower, full: true },
      { label: "PIC Area", val: site.picArea },
      { label: "Tim Patrol", val: site.timPatrol, editable: true },
      { label: "Total Height", val: site.totalHeight },
      { label: "Status Perkuatan", val: site.statusPerkuatan },
      { label: "Site Type", val: site.siteType }
    ];

    if (el.detailTechGrid) {
      el.detailTechGrid.innerHTML = techFields
        .map((f) => {
          const isPatrolEdit = f.editable && state.editingPatrolInline;
          const bodyHtml = isPatrolEdit
            ? `
              <div class="patrol-inline-box">
                <input
                  type="text"
                  id="inlinePatrolInput"
                  class="patrol-inline-input"
                  value="${escapeHtml(site.timPatrol === "-" ? "" : site.timPatrol)}"
                  placeholder="Nama tim patroli..."
                />
                <div class="patrol-inline-actions">
                  <button type="button" class="patrol-save-btn" data-patrol-save="1">Simpan</button>
                  <button type="button" class="patrol-cancel-btn" data-patrol-cancel="1">Batal</button>
                </div>
              </div>
            `
            : `<div class="tech-val" style="white-space:pre-line;">${escapeHtml(f.val)}</div>`;

          return `
            <div class="tech-item ${f.full ? "full-span" : ""}">
              <div class="tech-item-head">
                <div class="tech-label">${escapeHtml(f.label)}</div>
                ${
                  f.editable && !state.editingPatrolInline
                    ? `<button type="button" class="inline-edit-btn" data-edit-patrol="1">Edit</button>`
                    : ""
                }
              </div>
              ${bodyHtml}
            </div>
          `;
        })
        .join("");
    }

    if (el.detailAccessList) {
      el.detailAccessList.innerHTML = `
        <div class="access-row"><span>Jam Akses Lokasi</span><strong>${escapeHtml(site.jamAkses)}</strong></div>
        <div class="access-row"><span>Jenis Kunci / Gembok</span><strong>${escapeHtml(site.jenisKunci)}</strong></div>
        <div class="access-row"><span>PIC Lokal / Penjaga</span><strong>${escapeHtml(site.picLokal)}</strong></div>
        <div class="access-row"><span>No. Telepon</span><strong>${escapeHtml(site.noTelpPic || "-")}</strong></div>
      `;
    }

    const waNumber = normalizeWaPhone(site.noTelpPic);
    const waText = encodeURIComponent(
      `Halo ${site.picLokal}, saya tim lapangan iForte ingin koordinasi akses untuk site ${site.siteName} (${site.siteId}).`
    );

    if (el.detailContactActions) {
      el.detailContactActions.innerHTML = site.noTelpPic
        ? `
          <a href="tel:${escapeHtml(site.noTelpPic)}" class="btn-call">📞 Telepon Langsung</a>
          <a href="https://wa.me/${waNumber}?text=${waText}" target="_blank" rel="noopener noreferrer" class="btn-wa">💬 Chat WhatsApp</a>
        `
        : `<div class="empty-state-box" style="grid-column:1/-1; padding:10px;">Kontak PIC belum tersedia di sheet.</div>`;
    }

    renderPhotoGallery(site);
    el.detailPage?.classList.remove("hidden");
    el.detailPage?.setAttribute("aria-hidden", "false");
    if (options.resetScroll !== false) {
      const scrollBody = el.detailPage?.querySelector(".detail-scroll-body");
      if (scrollBody) scrollBody.scrollTop = 0;
    }
  }

  function normalizeWaPhone(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    return digits.startsWith("0") ? "62" + digits.slice(1) : digits;
  }

  function closeDetailPage() {
    state.editingPatrolInline = false;
    el.detailPage?.classList.add("hidden");
    el.detailPage?.setAttribute("aria-hidden", "true");
  }

  function loadSavedPhotos() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_PHOTOS_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function persistSavedPhotos() {
    try {
      localStorage.setItem(STORAGE_PHOTOS_KEY, JSON.stringify(state.savedPhotos));
    } catch {
      showToast("Penyimpanan lokal penuh, foto tersimpan di sesi aktif");
    }
  }

  function loadDriveConfig() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_DRIVE_KEY) || "null") || {
        folderName: "iForte_Site_Photos_Jabodetabek",
        folderId: "",
        clientId: ""
      };
    } catch {
      return { folderName: "iForte_Site_Photos_Jabodetabek", folderId: "", clientId: "" };
    }
  }

  function updateDriveStatusUI() {
    const hasWebhook = Boolean(getSheetActionUrl());
    const isConnected = Boolean(state.googleAccessToken) || hasWebhook;
    el.driveStatusDot?.classList.toggle("connected", isConnected);
    if (el.driveTargetHint) {
      el.driveTargetHint.textContent = `Folder terdaftar: "${state.driveConfig.folderName}"${
        state.googleAccessToken
          ? " (OAuth Drive Terhubung)"
          : hasWebhook
            ? " (Upload via Apps Script Web App)"
            : " (Lokal saja)"
      }`;
    }
    if (el.detailDrivePill) {
      el.detailDrivePill.innerHTML = `<span class="sync-dot"></span> ${
        state.googleAccessToken ? "Drive Terhubung" : hasWebhook ? "Web App Drive Siap" : "Lokal"
      }`;
    }
  }

  function renderPhotoGallery(site) {
    if (!el.photoGalleryGrid) return;
    const userPhotos = state.savedPhotos[site.uid] || state.savedPhotos[site.siteId] || [];
    const allPhotos = [...userPhotos, ...(site.photos || [])];

    if (allPhotos.length === 0) {
      el.photoGalleryGrid.innerHTML = `
        <div class="empty-state-box" style="grid-column:1/-1; padding:16px 8px;">
          <p>Belum ada foto dokumentasi untuk site ini. Ketuk tombol di atas untuk mengambil/menambah foto.</p>
        </div>
      `;
      return;
    }

    el.photoGalleryGrid.innerHTML = allPhotos
      .map((p, idx) => {
        const imgSrc = p.thumbUrl || p.url || "";
        return `
          <div class="photo-card" data-photo-idx="${idx}">
            <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(p.category)}" loading="lazy" />
            <div class="photo-card-meta">
              <span class="photo-card-cat">${escapeHtml(p.category)}</span>
              <span class="photo-card-drive">${p.uploaded ? "☁️" : "⚠️"} ${escapeHtml(p.driveStatus)} • ${escapeHtml(p.timestamp)}</span>
              ${
                p.driveUrl
                  ? `<a href="${escapeHtml(p.driveUrl)}" target="_blank" rel="noopener noreferrer" class="photo-drive-link" onclick="event.stopPropagation()">Buka di Drive ↗</a>`
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");

    el.photoGalleryGrid.querySelectorAll(".photo-card").forEach((card, idx) => {
      card.addEventListener("click", () => {
        const photo = allPhotos[idx];
        const previewSrc = photo.thumbUrl || photo.url || "";
        if (el.lightboxImg) el.lightboxImg.src = previewSrc;
        if (el.lightboxCaption) {
          const folderNote = photo.subFolderName ? ` • Folder: ${photo.subFolderName}` : "";
          const linkNote = photo.driveUrl ? ` • ${photo.driveUrl}` : "";
          el.lightboxCaption.textContent = `${site.siteName} • ${photo.category} (${photo.driveStatus})${folderNote}${linkNote}`;
        }
        el.photoLightbox?.classList.remove("hidden");
      });
    });
  }

  function compressImageToDataUrl(file, maxWidth = 1280, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(String(reader.result || ""));
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve(String(reader.result || ""));
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  async function uploadPhotoViaAppsScript(site, category, dataUrl) {
    const endpoint = getSheetActionUrl();
    if (!endpoint) throw new Error("URL Apps Script kosong");

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "upload_site_photo",
        siteUid: site.uid,
        siteId: site.siteId,
        prtId: site.protelindoSiteId,
        siteName: site.siteName,
        category,
        mimeType: "image/jpeg",
        base64: dataUrl,
        folderId: (state.driveConfig?.folderId || "").trim(),
        folderName: (state.driveConfig?.folderName || "iForte_Site_Photos_Jabodetabek").trim()
      })
    });

    const rawText = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${rawText.slice(0, 120)}`);

    let result;
    try {
      result = JSON.parse(rawText);
    } catch {
      throw new Error(`Respons Apps Script bukan JSON: ${rawText.slice(0, 120)}`);
    }

    if (!result || result.ok !== true) {
      throw new Error(result?.error || "Upload ke Apps Script gagal");
    }
    return result;
  }

  async function uploadFileToGoogleDrive(file, fileName) {
    const metadata = { name: fileName, mimeType: file.type || "image/jpeg" };
    if (state.driveConfig.folderId) metadata.parents = [state.driveConfig.folderId.trim()];
    const form = new FormData();
    form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
    form.append("file", file);
    const res = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${state.googleAccessToken}` },
        body: form
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function handlePhotoUpload(file) {
    if (!file || !state.selectedSiteUid) return;
    const site = state.sites.find((s) => s.uid === state.selectedSiteUid);
    if (!site) return;

    const category = el.photoCategorySelect?.value || "Kondisi Tower";
    showToast("Mengompres & mengunggah foto ke Google Drive...");

    const dataUrl = await compressImageToDataUrl(file, 1280, 0.8);
    let driveStatus = "Gagal Upload Drive (Lokal)";
    let driveUrl = "";
    let thumbUrl = "";
    let driveFileId = "";
    let subFolderName = "";
    let uploaded = false;

    try {
      const result = await uploadPhotoViaAppsScript(site, category, dataUrl);
      driveStatus = `Drive (${result.folderName || state.driveConfig.folderName})`;
      driveUrl = result.viewUrl || "";
      thumbUrl = result.thumbUrl || "";
      driveFileId = result.fileId || "";
      subFolderName = result.subFolderName || "";
      uploaded = true;
    } catch (err) {
      console.warn("Upload via Apps Script gagal, mencoba OAuth jika ada:", err);
      if (state.googleAccessToken) {
        try {
          const oauthRes = await uploadFileToGoogleDrive(file, `${site.siteId}_${category}_${Date.now()}.jpg`);
          driveStatus = "Drive (OAuth)";
          driveUrl = oauthRes.webViewLink || "";
          driveFileId = oauthRes.id || "";
          uploaded = true;
        } catch (oauthErr) {
          console.warn("Upload OAuth juga gagal:", oauthErr);
          driveStatus = `Gagal Drive (${err.message || "Error"})`;
        }
      } else {
        driveStatus = `Gagal Drive (${err.message || "Cek Deploy/CORS"})`;
      }
    }

    if (!state.savedPhotos[site.uid]) state.savedPhotos[site.uid] = [];
    state.savedPhotos[site.uid].unshift({
      url: uploaded ? (thumbUrl || dataUrl) : dataUrl,
      thumbUrl: thumbUrl || "",
      category,
      uploaded,
      driveStatus,
      driveUrl,
      driveFileId,
      subFolderName,
      timestamp: new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })
    });

    persistSavedPhotos();
    renderPhotoGallery(site);

    showToast(
      uploaded
        ? `Foto "${category}" tersimpan di Google Drive!`
        : `Foto "${category}" gagal masuk Drive — cek Console/Executions.`
    );
  }

  function bindEvents() {
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    el.btnResetOrigin?.addEventListener("click", resetOriginToGps);

    el.resultCounterBadge?.addEventListener("click", () => {
      if (!state.filteredSites.length) {
        showToast("Tidak ada site untuk ditampilkan");
        return;
      }
      el.pinSummaryCard?.classList.add("hidden");
      state.radiusPanelOpen = !state.radiusPanelOpen;
      renderRadiusResultsPanel(state.radiusPanelOpen);
    });

    el.resultCounterBadge?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        el.resultCounterBadge.click();
      }
    });

    el.dbSearchInput?.addEventListener("input", () => {
      state.dbPage = 1;
      renderDatabaseView();
    });

    el.dbTenantSelect?.addEventListener("change", () => {
      state.dbPage = 1;
      renderDatabaseView();
    });

    el.btnDbSync?.addEventListener("click", async () => {
      showToast("Menyinkronkan data siteapk...");
      state.dbPage = 1;
      await loadSitesData();
      renderFilterChips();
      updateOriginBannerUI();
      applyFiltersAndRender(false);
      renderDatabaseView();
      renderRadiusResultsPanel(false);
      showToast(`Sinkron selesai (${state.sites.length} site)`);
    });

    el.dbListContainer?.addEventListener("click", (e) => {
      if (e.target.closest("#btnDbPrev")) {
        if (state.dbPage > 1) {
          state.dbPage -= 1;
          renderDatabaseView();
          el.databaseView?.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }
      if (e.target.closest("#btnDbNext")) {
        const rows = getFilteredDatabaseRows();
        const totalPages = Math.max(1, Math.ceil(rows.length / (state.dbPageSize || 150)));
        if (state.dbPage < totalPages) {
          state.dbPage += 1;
          renderDatabaseView();
          el.databaseView?.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }
      const detailBtn = e.target.closest("[data-db-detail]");
      if (detailBtn) {
        openDetailPage(detailBtn.dataset.dbDetail, { preserveInlineState: false });
        return;
      }
      const mapBtn = e.target.closest("[data-db-map]");
      if (mapBtn) {
        switchTab("beranda");
        selectSite(mapBtn.dataset.dbMap, true);
        return;
      }
      const originBtn = e.target.closest("[data-db-origin]");
      if (originBtn) {
        switchTab("beranda");
        setSiteAsOrigin(originBtn.dataset.dbOrigin);
      }
    });

    el.searchInput?.addEventListener("focus", () => {
      if (el.searchInput.value.trim()) renderSearchSuggestions(true);
    });

    el.searchInput?.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      el.clearSearchBtn?.classList.toggle("hidden", !state.searchQuery);
      applyFiltersAndRender(false);
      renderSearchSuggestions(false);
      renderRadiusResultsPanel(false);
    });

    el.searchForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.searchQuery = el.searchInput?.value || "";
      applyFiltersAndRender(true);
      renderSearchSuggestions(true);
      renderRadiusResultsPanel(false);
    });

    el.clearSearchBtn?.addEventListener("click", () => {
      state.searchQuery = "";
      if (el.searchInput) el.searchInput.value = "";
      el.clearSearchBtn.classList.add("hidden");
      el.searchSuggestions?.classList.add("hidden");
      applyFiltersAndRender(true);
      renderRadiusResultsPanel(false);
    });

    el.searchSuggestions?.addEventListener("pointerdown", (e) => {
      if (e.target.closest("#btnCloseSuggestions")) {
        e.preventDefault();
        el.searchSuggestions.classList.add("hidden");
        return;
      }
      const item = e.target.closest("[data-suggest-uid]");
      if (!item) return;
      e.preventDefault();
      selectSite(item.dataset.suggestUid, true);
      el.searchSuggestions.classList.add("hidden");
      el.searchInput?.blur();
    });

    document.addEventListener("pointerdown", (e) => {
      if (!e.target.closest(".search-bar-form")) {
        el.searchSuggestions?.classList.add("hidden");
      }
    });

    el.tenantFilterList?.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-tenant]");
      if (!chip) return;
      state.selectedTenant = chip.dataset.tenant;
      renderFilterChips();
      applyFiltersAndRender(true);
      renderRadiusResultsPanel(false);
    });

    el.radiusFilterGroup?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-radius]");
      if (!btn) return;
      state.selectedRadiusKm = btn.dataset.radius;
      el.radiusFilterGroup.querySelectorAll(".radius-btn").forEach((b) => b.classList.toggle("active", b === btn));
      hideSitePanelsOnRadiusChange();
      drawRadiusCircle();
      applyFiltersAndRender(true);
    });

    el.radiusResultsPanel?.addEventListener("click", (e) => {
      if (e.target.closest("#btnCloseRadiusPanel")) {
        state.radiusPanelOpen = false;
        el.radiusResultsPanel.classList.add("hidden");
        el.radiusResultsPanel.innerHTML = "";
        return;
      }

      const detailBtn = e.target.closest("[data-radius-detail]");
      if (detailBtn) {
        openDetailPage(detailBtn.dataset.radiusDetail, { preserveInlineState: false });
        return;
      }

      const focusBtn = e.target.closest("[data-radius-focus]");
      if (focusBtn) {
        selectSite(focusBtn.dataset.radiusFocus, true);
        state.radiusPanelOpen = false;
        el.radiusResultsPanel.classList.add("hidden");
        return;
      }

      const originBtn = e.target.closest("[data-radius-origin]");
      if (originBtn) {
        setSiteAsOrigin(originBtn.dataset.radiusOrigin);
        return;
      }

      const routeLink = e.target.closest("[data-radius-route]");
      if (routeLink) {
        const site = state.sites.find((s) => s.uid === routeLink.dataset.radiusRoute);
        if (site) {
          e.preventDefault();
          state.radiusPanelOpen = false;
          el.radiusResultsPanel.classList.add("hidden");
          selectSite(site.uid, false);
          drawInAppRoute(site.latitude, site.longitude, site.siteName);
        }
      }
    });

    el.btnLayerMenu?.addEventListener("click", (e) => {
      e.stopPropagation();
      el.layerPopover?.classList.toggle("hidden");
    });

    el.layerPopover?.addEventListener("click", (e) => {
      const opt = e.target.closest("[data-layer]");
      if (opt) setMapLayer(opt.dataset.layer);
    });

    el.btnLocateMe?.addEventListener("click", () => {
      state.originMode = "gps";
      state.anchorSiteUid = null;
      updateOriginBannerUI();
      detectUserLocation(false);
    });
    el.gpsStatusPill?.addEventListener("click", () => detectUserLocation(false));

    el.btnClosePinCard?.addEventListener("click", () => {
      clearInAppRoute();
      el.pinSummaryCard?.classList.add("hidden");
    });

    el.pinCardRouteBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      const lat = parseFloat(el.pinCardRouteBtn.dataset.lat);
      const lng = parseFloat(el.pinCardRouteBtn.dataset.lng);
      const name = el.pinCardRouteBtn.dataset.name || el.pinCardName?.textContent || "Site";
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        drawInAppRoute(lat, lng, name);
      }
    });

    el.pinCardDetailBtn?.addEventListener("click", () => {
      if (el.pinCardDetailBtn.dataset.siteUid) {
        openDetailPage(el.pinCardDetailBtn.dataset.siteUid, { preserveInlineState: false });
      }
    });

    el.pinCardOriginBtn?.addEventListener("click", () => {
      const uid = el.pinCardOriginBtn.dataset.siteUid;
      if (uid) setSiteAsOrigin(uid);
    });

    [el.detailTopRouteBtn, el.detailGmapsBtn].forEach((btn) => {
      btn?.addEventListener("click", (e) => {
        const lat = parseFloat(btn.dataset.lat);
        const lng = parseFloat(btn.dataset.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng) && (isIosDevice() || isAndroidDevice())) {
          e.preventDefault();
          openExternalRoute(lat, lng);
        }
      });
    });

    el.btnDetailBack?.addEventListener("click", closeDetailPage);
    el.copySiteIdBtn?.addEventListener("click", () => copyText(el.detailSiteId?.textContent || "", "Site ID"));
    el.copyProtelindoBtn?.addEventListener("click", () => copyText(el.detailProtelindoId?.textContent || "", "Protelindo Site ID"));

    el.detailTechGrid?.addEventListener("click", (e) => {
      if (e.target.closest("[data-edit-patrol]")) {
        state.editingPatrolInline = true;
        openDetailPage(state.selectedSiteUid, { preserveInlineState: true, resetScroll: false });
        setTimeout(() => {
          const inp = document.getElementById("inlinePatrolInput");
          inp?.focus();
          inp?.select();
        }, 30);
        return;
      }

      if (e.target.closest("[data-patrol-cancel]")) {
        state.editingPatrolInline = false;
        openDetailPage(state.selectedSiteUid, { preserveInlineState: true, resetScroll: false });
        return;
      }

      if (e.target.closest("[data-patrol-save]")) {
        const inp = document.getElementById("inlinePatrolInput");
        commitPatrolInlineEdit(inp?.value ?? "");
      }
    });

    el.detailTechGrid?.addEventListener("keydown", (e) => {
      if (e.target.id !== "inlinePatrolInput") return;
      if (e.key === "Enter") {
        e.preventDefault();
        commitPatrolInlineEdit(e.target.value);
      } else if (e.key === "Escape") {
        e.preventDefault();
        state.editingPatrolInline = false;
        openDetailPage(state.selectedSiteUid, { preserveInlineState: true, resetScroll: false });
      }
    });

    el.btnAddPhoto?.addEventListener("click", () => el.photoFileInput?.click());
    el.photoFileInput?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) handlePhotoUpload(file);
      e.target.value = "";
    });

    el.btnDriveSettings?.addEventListener("click", () => {
      if (el.driveFolderNameInput) el.driveFolderNameInput.value = state.driveConfig.folderName || "";
      if (el.driveFolderIdInput) el.driveFolderIdInput.value = state.driveConfig.folderId || "";
      if (el.driveClientIdInput) el.driveClientIdInput.value = state.driveConfig.clientId || "";
      el.driveModal?.classList.remove("hidden");
    });

    el.btnCloseDriveModal?.addEventListener("click", () => el.driveModal?.classList.add("hidden"));
    el.btnSaveDriveConfig?.addEventListener("click", () => {
      state.driveConfig = {
        folderName: el.driveFolderNameInput?.value.trim() || "iForte_Site_Photos_Jabodetabek",
        folderId: el.driveFolderIdInput?.value.trim() || "",
        clientId: el.driveClientIdInput?.value.trim() || ""
      };
      localStorage.setItem(STORAGE_DRIVE_KEY, JSON.stringify(state.driveConfig));
      updateDriveStatusUI();
      el.driveModal?.classList.add("hidden");
      showToast("Pengaturan Google Drive disimpan");
    });

    el.btnConnectGoogleAuth?.addEventListener("click", () => {
      const folderName = el.driveFolderNameInput?.value.trim() || "iForte_Site_Photos_Jabodetabek";
      const folderId = el.driveFolderIdInput?.value.trim() || "";
      const clientId = el.driveClientIdInput?.value.trim() || "";

      state.driveConfig = { folderName, folderId, clientId };
      localStorage.setItem(STORAGE_DRIVE_KEY, JSON.stringify(state.driveConfig));

      if (!clientId) return showToast("Masukkan Google OAuth Client ID terlebih dahulu");
      if (!window.google?.accounts?.oauth2) return showToast("Google Identity Services belum termuat");

      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/drive.file",
        callback: (resp) => {
          if (resp.error) {
            showToast(`Gagal hubungkan Drive: ${resp.error}`);
            return;
          }
          if (resp.access_token) {
            state.googleAccessToken = resp.access_token;
            updateDriveStatusUI();
            el.driveModal?.classList.add("hidden");
            showToast("Berhasil terhubung ke Google Drive!");
          }
        }
      });
      tokenClient.requestAccessToken();
    });

    el.btnCloseLightbox?.addEventListener("click", () => el.photoLightbox?.classList.add("hidden"));
    el.photoLightbox?.addEventListener("click", (e) => {
      if (e.target === el.photoLightbox) el.photoLightbox.classList.add("hidden");
    });
  }

  function copyText(text, label) {
    if (!text) return;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => showToast(`${label} disalin: ${text}`));
    } else {
      showToast(`${label}: ${text}`);
    }
  }

  let toastTimer;
  function showToast(msg) {
    if (!el.toastBanner) return;
    el.toastBanner.textContent = msg;
    el.toastBanner.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toastBanner.classList.add("hidden"), 2600);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
