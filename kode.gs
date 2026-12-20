// === KONFIGURASI UTAMA ===
var scriptSet = PropertiesService.getScriptProperties();

// HUBUNGKAN DENGAN TELEGRAM, GOOGLE SHEET, DAN GEMINI AI
var token = '9181866389:AAG55Zm5c2GQlelpWm9lmk8gCdszSfqGffQ'; // Token Bot Telegram
var geminiApiKey = "AQ.Ab8RN6LU8a-q9_vWzlciNEoIEigmBA9-llGKfpBwARiZ2YlgOA"; // API Key Gemini
var sheetID = "1myI-dKxsvkBCMjpPR6hsSdFKhaWkACOcmIasCuyd2ko"; // ID Google Sheet
var sheetName = "siteapk"; // Nama Tab Sheet
var webAppURL = "https://script.google.com/macros/s/AKfycbyrDeSRz_k4YzUS2-zG2NCTe2EYqwFaxV27JHHHia15g_c2rwU4tyoRdSFyIORmnuvObA/exec"; // Web App URL setelah Deploy

// KONFIGURASI FOLDER FOTO GOOGLE DRIVE
const DEFAULT_PHOTO_FOLDER_NAME = "iForte_Site_Photos_Jabodetabek";
// Bisa diisi Folder ID murni atau URL folder Drive (otomatis diekstrak ID-nya)
const DEFAULT_PHOTO_FOLDER_ID = "1GWOdk-6oVrFd0l7v2MlxpJjB5YHdJNik";

// SETTING DATA APA SAJA YANG AKAN DIINPUT
var dataInput = /\/No: (.*)\n\nProtelindo Site ID: (.*)\n\nSite ID: (.*)\n\nSite Name: (.*)\nName Tenant: (.*)\nlatitude: (.*)\nLongitude: (.*)\nTenant: (.*)\nPlan PM : (.*)\nKode Padlock : (.*)\nType Tower : (.*)\nPic Area : (.*)\nTim Patrol: (.*)\nLink Gmaps: (.*)/gmi;
var validasiData = /:\s{0,1}(.+)/ig;

// PESAN JIKA FORMAT DATA YANG DIKIRIM SALAH
var errorMessage = "😔 Format Anda Salah! Ketik /help untuk melihat daftar perintah.";

// URUTAN KOLOM DI GOOGLE SHEET (harus sama persis dengan urutan appendRow di fungsi tulis)
var headerKolom = [
  "Tanggal", "Waktu", "Nama", "No", "Protelindo Site ID", "Site ID",
  "Site Name", "Nama Tenant", "Latitude", "Longitude", "Tenant",
  "Plan PM", "Kode Padlock", "Type Tower", "Pic Area", "Tim Patrol",
  "Total Height", "Status Perkuatan", "Site Type"
];

// BATAS JUMLAH HASIL YANG DITAMPILKAN AGAR PESAN TELEGRAM TIDAK KEPANJANGAN
var maxHasilCari = 5;
var maxRiwayat = 10;
var defaultRiwayat = 5;

// ==========================================
// 1. FUNGSI INPUT DATA KE SPREADSHEET
// ==========================================

function tulis(dataInput) {
  var sheet = SpreadsheetApp.openById(sheetID).getSheetByName(sheetName);
  var lRow = sheet.getLastRow();
  sheet.appendRow(dataInput);
  Logger.log("Data ditulis pada baris: " + (lRow + 1));
}

function testUpdatePatrol() {
  var res = updateSiteContactInSheet({
    action: "update_site_contact",
    site_id: "JK-JKT-0373",
    prt_id: "JAW-CCJ-0496-E-P",
    site_name: "A. Yani 1_BTF",
    timPatrol: "TEST-PATROL"
  });
  Logger.log(JSON.stringify(res));
}

function testDriveFolder() {
  var folderId = extractDriveFolderId(DEFAULT_PHOTO_FOLDER_ID);
  var rootFolder = DriveApp.getFolderById(folderId);
  var subFolder = getOrCreateSubFolder(rootFolder, "TEST_DIAGNOSIS_SITE");
  var blob = Utilities.newBlob("test upload drive", "text/plain", "test_drive_check.txt");
  var file = subFolder.createFile(blob);

  Logger.log("Root Folder : " + rootFolder.getName() + " (" + rootFolder.getId() + ")");
  Logger.log("Sub Folder  : " + subFolder.getName() + " (" + subFolder.getId() + ")");
  Logger.log("File ID     : " + file.getId());
  Logger.log("View URL    : " + file.getUrl());
}

function breakData(update) {
  var ret = errorMessage;
  var msg = update.message;
  var str = msg.text;
  var match = str.match(validasiData);

  if (match && match.length == 16) {
    for (var i = 0; i < match.length; i++) {
      match[i] = match[i].replace(':', '').trim();
    }

    ret = "😊 Data (<b>" + escapeHtml(match[0]) + "</b> - " + escapeHtml(match[3]) + ") Berhasil Saya Simpan. Terimakasih!.";

    var simpan = match;
    var nama = msg.from.first_name;
    if (msg.from.last_name) {
      nama += " " + msg.from.last_name;
    }

    simpan.unshift(nama);

    var waktu = jamConverter(msg.date);
    simpan.unshift(waktu);

    var tanggal = tanggalConverter(msg.date);
    simpan.unshift(tanggal);

    tulis(simpan);
  }
  return ret;
}

// ==========================================
// 2. FITUR PENCARIAN & RIWAYAT DATA
// ==========================================

function cariData(keyword) {
  var sheet = SpreadsheetApp.openById(sheetID).getSheetByName(sheetName);
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return [];

  var data = sheet.getRange(1, 1, lastRow, headerKolom.length).getValues();
  var hasil = [];
  var kunci = keyword.toLowerCase().trim();

  for (var i = 0; i < data.length; i++) {
    var rowStr = data[i].join(' ').toLowerCase();
    if (rowStr.indexOf(kunci) !== -1) {
      hasil.push(data[i]);
    }
  }
  return hasil;
}

function formatBarisData(row) {
  var teks = "";

  for (var i = 0; i < headerKolom.length; i++) {
    if (i === 19) continue;
    var nilai = row[i];
    if (nilai === "" || nilai === null) {
      nilai = "-";
    }
    teks += "<b>" + headerKolom[i] + ":</b> " + escapeHtml(String(nilai)) + "\n";
  }

  var latitude = row[8];
  var longitude = row[9];

  if (latitude !== "" && longitude !== "" && latitude !== null && longitude !== null) {
    var lat = String(latitude).replace(",", ".").trim();
    var lon = String(longitude).replace(",", ".").trim();
    var linkMaps = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(lat + "," + lon);
    teks += "\n📍 <a href=\"" + linkMaps + "\"><b>BUKA GOOGLE MAPS</b></a>\n";
  } else {
    teks += "\n📍 Koordinat belum tersedia.\n";
  }

  return teks;
}

function ambilRiwayat(jumlah) {
  var sheet = SpreadsheetApp.openById(sheetID).getSheetByName(sheetName);
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return [];

  var startRow = Math.max(1, lastRow - jumlah + 1);
  var jumlahBaris = lastRow - startRow + 1;
  var data = sheet.getRange(startRow, 1, jumlahBaris, headerKolom.length).getValues();

  return data.reverse();
}

function handleCari(keyword) {
  if (!keyword || keyword.trim() === "") {
    return "🔍 Contoh pemakaian: <code>/cari nama_atau_kata_kunci</code>";
  }

  var hasil = cariData(keyword);

  if (hasil.length === 0) {
    return "😔 Data dengan kata kunci \"<b>" + escapeHtml(keyword) + "</b>\" tidak ditemukan.";
  }

  var teks = "🔍 Ditemukan <b>" + hasil.length + "</b> data untuk \"" + escapeHtml(keyword) + "\":\n\n";
  var tampil = Math.min(hasil.length, maxHasilCari);

  for (var i = 0; i < tampil; i++) {
    teks += "— — — — —\n" + formatBarisData(hasil[i]);
  }
  teks += "— — — — —\n";

  if (hasil.length > maxHasilCari) {
    teks += "\n📌 Menampilkan " + maxHasilCari + " dari " + hasil.length + " hasil. Perkecil kata kunci untuk hasil lebih spesifik.";
  }

  return teks;
}

function handleRiwayat(jumlahStr) {
  var jumlah = jumlahStr ? parseInt(jumlahStr, 10) : defaultRiwayat;
  if (isNaN(jumlah) || jumlah < 1) jumlah = defaultRiwayat;
  if (jumlah > maxRiwayat) jumlah = maxRiwayat;

  var data = ambilRiwayat(jumlah);

  if (data.length === 0) {
    return "📭 Belum ada data yang tersimpan.";
  }

  var teks = "🗂️ <b>" + data.length + " Data Terakhir:</b>\n\n";
  for (var i = 0; i < data.length; i++) {
    teks += "— — — — —\n" + formatBarisData(data[i]);
  }
  teks += "— — — — —";

  return teks;
}

// ==========================================
// 3. FITUR CARI 5 SITE TERDEKAT (RULER LINE + JARAK PERJALANAN + GEMINI)
// ==========================================

function hitungRadiusRulerKm(lat1, lon1, lat2, lon2) {
  var R = 6378.137;
  var dLat = (lat2 - lat1) * Math.PI / 180;
  var dLon = (lon2 - lon1) * Math.PI / 180;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
  var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function hitungJarakPerjalanan(lat1, lon1, lat2, lon2) {
  try {
    var directions = Maps.newDirectionFinder()
      .setOrigin(lat1, lon1)
      .setDestination(lat2, lon2)
      .setMode(Maps.DirectionFinder.Mode.DRIVING)
      .getDirections();

    if (directions && directions.routes && directions.routes.length > 0) {
      var leg = directions.routes[0].legs[0];
      var jarakTeks = leg.distance.text;
      var durasiTeks = leg.duration.text
        .replace(/hours?/g, "jam")
        .replace(/mins?/g, "mnt");

      return jarakTeks + " (~" + durasiTeks + ")";
    }
  } catch (e) {
    Logger.log("Maps Direction Error: " + e.toString());
  }
  return "Rute jalan tidak tersedia";
}

function cariSiteTerdekat(userLat, userLon) {
  var sheet = SpreadsheetApp.openById(sheetID).getSheetByName(sheetName);
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return [];

  var data = sheet.getRange(1, 1, lastRow, headerKolom.length).getValues();
  var hasil = [];

  for (var i = 0; i < data.length; i++) {
    if (String(data[i][8]).toLowerCase() === "latitude") continue;

    var rawLat = String(data[i][8]).replace(",", ".").trim();
    var rawLon = String(data[i][9]).replace(",", ".").trim();

    var lat = parseFloat(rawLat);
    var lon = parseFloat(rawLon);

    if (!isNaN(lat) && !isNaN(lon) && lat !== 0 && lon !== 0) {
      var jarakKm = hitungRadiusRulerKm(userLat, userLon, lat, lon);
      var jarakMeter = Math.round(jarakKm * 1000);
      var labelRuler = jarakKm < 1
        ? jarakMeter + " m (" + jarakKm.toFixed(2) + " km)"
        : jarakKm.toFixed(2) + " km (" + jarakMeter + " m)";

      hasil.push({
        protelindo_id: data[i][4] ? String(data[i][4]).trim() : "-",
        site_id: data[i][5] ? String(data[i][5]).trim() : "-",
        site_name: data[i][6] ? String(data[i][6]).trim() : "Tanpa Nama",
        nama_tenant: data[i][7] ? String(data[i][7]).trim() : "-",
        tenant: data[i][10] ? String(data[i][10]).trim() : "-",
        lat: lat,
        lon: lon,
        jarak_km: parseFloat(jarakKm.toFixed(2)),
        radius_ruler: labelRuler,
        jarak_perjalanan: ""
      });
    }
  }

  hasil.sort(function(a, b) {
    return a.jarak_km - b.jarak_km;
  });

  var top5 = hasil.slice(0, 5);

  for (var j = 0; j < top5.length; j++) {
    top5[j].jarak_perjalanan = hitungJarakPerjalanan(userLat, userLon, top5[j].lat, top5[j].lon);
  }

  return top5;
}

function cariSiteAcuan(keyword) {
  var sheet = SpreadsheetApp.openById(sheetID).getSheetByName(sheetName);
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return null;

  var data = sheet.getRange(1, 1, lastRow, headerKolom.length).getValues();
  var kunci = keyword.toLowerCase().trim();
  var kandidatParsial = null;

  for (var i = 0; i < data.length; i++) {
    if (String(data[i][8]).toLowerCase() === "latitude") continue;

    var protelindoId = data[i][4] ? String(data[i][4]).trim() : "";
    var siteId = data[i][5] ? String(data[i][5]).trim() : "";
    var siteName = data[i][6] ? String(data[i][6]).trim() : "";

    var rawLat = String(data[i][8]).replace(",", ".").trim();
    var rawLon = String(data[i][9]).replace(",", ".").trim();
    var lat = parseFloat(rawLat);
    var lon = parseFloat(rawLon);

    if (isNaN(lat) || isNaN(lon) || lat === 0 || lon === 0) continue;

    if (
      protelindoId.toLowerCase() === kunci ||
      siteId.toLowerCase() === kunci ||
      siteName.toLowerCase() === kunci
    ) {
      return {
        protelindo_id: protelindoId || "-",
        site_id: siteId || "-",
        site_name: siteName || "Tanpa Nama",
        lat: lat,
        lon: lon
      };
    }

    if (
      !kandidatParsial &&
      (protelindoId.toLowerCase().indexOf(kunci) !== -1 ||
       siteId.toLowerCase().indexOf(kunci) !== -1 ||
       siteName.toLowerCase().indexOf(kunci) !== -1)
    ) {
      kandidatParsial = {
        protelindo_id: protelindoId || "-",
        site_id: siteId || "-",
        site_name: siteName || "Tanpa Nama",
        lat: lat,
        lon: lon
      };
    }
  }

  return kandidatParsial;
}

function prosesCariSiteTerdekatDariSite(bot, keyword) {
  if (!keyword || keyword.trim() === "") {
    return bot.replyWithForceReply("masukan site iforte yang terdekat");
  }

  var siteAcuan = cariSiteAcuan(keyword);
  if (!siteAcuan) {
    return bot.replyToSender("😔 Site acuan dengan kata kunci \"<b>" + escapeHtml(keyword) + "</b>\" tidak ditemukan atau koordinatnya kosong.");
  }

  bot.replyToSender(
    "🔍 <i>Titik Acuan: <b>" + escapeHtml(siteAcuan.site_name) + "</b> (<code>" + escapeHtml(siteAcuan.site_id) + "</code>)\n" +
    "Sedang mencari 5 site iforte terdekat di sekitarnya...</i>"
  );

  var sheet = SpreadsheetApp.openById(sheetID).getSheetByName(sheetName);
  var lastRow = sheet.getLastRow();
  var data = sheet.getRange(1, 1, lastRow, headerKolom.length).getValues();
  var hasil = [];

  for (var i = 0; i < data.length; i++) {
    if (String(data[i][8]).toLowerCase() === "latitude") continue;

    var rawLat = String(data[i][8]).replace(",", ".").trim();
    var rawLon = String(data[i][9]).replace(",", ".").trim();
    var lat = parseFloat(rawLat);
    var lon = parseFloat(rawLon);

    if (!isNaN(lat) && !isNaN(lon) && lat !== 0 && lon !== 0) {
      var pId = data[i][4] ? String(data[i][4]).trim() : "-";
      var sId = data[i][5] ? String(data[i][5]).trim() : "-";
      var sName = data[i][6] ? String(data[i][6]).trim() : "Tanpa Nama";

      if (
        (sId !== "-" && sId === siteAcuan.site_id) ||
        (pId !== "-" && pId === siteAcuan.protelindo_id) ||
        (lat === siteAcuan.lat && lon === siteAcuan.lon)
      ) {
        continue;
      }

      var jarakKm = hitungRadiusRulerKm(siteAcuan.lat, siteAcuan.lon, lat, lon);
      var jarakMeter = Math.round(jarakKm * 1000);
      var labelRuler = jarakKm < 1
        ? jarakMeter + " m (" + jarakKm.toFixed(2) + " km)"
        : jarakKm.toFixed(2) + " km (" + jarakMeter + " m)";

      hasil.push({
        protelindo_id: pId,
        site_id: sId,
        site_name: sName,
        nama_tenant: data[i][7] ? String(data[i][7]).trim() : "-",
        tenant: data[i][10] ? String(data[i][10]).trim() : "-",
        lat: lat,
        lon: lon,
        jarak_km: parseFloat(jarakKm.toFixed(2)),
        radius_ruler: labelRuler,
        jarak_perjalanan: ""
      });
    }
  }

  if (hasil.length === 0) {
    return bot.replyToSender("⚠️ Tidak ada data site lain di sekitar <b>" + escapeHtml(siteAcuan.site_name) + "</b>.");
  }

  hasil.sort(function(a, b) {
    return a.jarak_km - b.jarak_km;
  });

  var top5 = hasil.slice(0, 5);
  for (var j = 0; j < top5.length; j++) {
    top5[j].jarak_perjalanan = hitungJarakPerjalanan(siteAcuan.lat, siteAcuan.lon, top5[j].lat, top5[j].lon);
  }

  var headerInfo = "🏢 <b>Titik Acuan:</b> " + escapeHtml(siteAcuan.site_name) + " (<code>" + escapeHtml(siteAcuan.site_id) + "</code>)\n\n";
  var hasilPesan = formatDenganGemini(siteAcuan.lat, siteAcuan.lon, top5);
  return bot.replyToSender(headerInfo + hasilPesan);
}

function formatDenganGemini(userLat, userLon, daftarSite) {
  if (!geminiApiKey || geminiApiKey === "ISI_API_KEY_DARI_GOOGLE_AI_STUDIO") {
    return formatManualHtmlFallback(daftarSite);
  }

  try {
    var url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + geminiApiKey;

    var prompt = "Saya teknisi lapangan di koordinat " + userLat + ", " + userLon + ".\n" +
      "Berikut adalah data JSON 5 site iForte terdekat dari database:\n" +
      JSON.stringify(daftarSite) + "\n\n" +
      "Buatkan pesan balasan singkat dan rapi untuk Telegram menggunakan format HTML (HANYA gunakan tag <b>, <i>, <code>, atau <a href=\"...\">). JANGAN gunakan format Markdown seperti ** atau #.\n" +
      "Untuk setiap site WAJIB tampilkan semua informasi berikut secara berurutan:\n" +
      "1. Nomor urut & <b>Site Name</b>\n" +
      "2. Jarak Perjalanan: <b>jarak_perjalanan</b>\n" +
      "3. Radius Ruler Line: <b>radius_ruler</b>\n" +
      "4. Protelindo Site ID: <code>protelindo_id</code>\n" +
      "5. Site ID: <code>site_id</code>\n" +
      "6. Nama Tenant: nama_tenant\n" +
      "7. Tenant: tenant\n" +
      "8. Link navigasi: <a href=\"https://www.google.com/maps/dir/?api=1&destination=LAT,LON\">📍 Buka Navigasi Google Maps</a>";

    var payload = {
      contents: [{ parts: [{ text: prompt }] }]
    };

    var res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    if (res.getResponseCode() === 200) {
      var json = JSON.parse(res.getContentText());
      if (json.candidates && json.candidates.length > 0) {
        return json.candidates[0].content.parts[0].text;
      }
    } else {
      Logger.log("Gemini API Error: " + res.getContentText());
    }
  } catch (e) {
    Logger.log("Exception Gemini: " + e.toString());
  }

  return formatManualHtmlFallback(daftarSite);
}

function formatManualHtmlFallback(daftarSite) {
  var pesan = "📍 <b>5 Site iForte Terdekat dari Lokasi Anda:</b>\n\n";
  for (var i = 0; i < daftarSite.length; i++) {
    var s = daftarSite[i];
    var linkMaps = "https://www.google.com/maps/dir/?api=1&destination=" + s.lat + "," + s.lon;
    pesan += (i + 1) + ". <b>" + escapeHtml(s.site_name) + "</b>\n";
    pesan += "   • <b>Jarak Perjalanan:</b> " + escapeHtml(s.jarak_perjalanan) + "\n";
    pesan += "   • <b>Radius Ruler Line:</b> " + escapeHtml(s.radius_ruler) + "\n";
    pesan += "   • <b>Protelindo Site ID:</b> <code>" + escapeHtml(s.protelindo_id) + "</code>\n";
    pesan += "   • <b>Site ID:</b> <code>" + escapeHtml(s.site_id) + "</code>\n";
    pesan += "   • <b>Nama Tenant:</b> " + escapeHtml(s.nama_tenant) + "\n";
    pesan += "   • <b>Tenant:</b> " + escapeHtml(s.tenant) + "\n";
    pesan += "   • <a href=\"" + linkMaps + "\">🗺️ Buka Rute Google Maps</a>\n\n";
  }
  return pesan;
}

// ==========================================
// 4. HELPER KONVERSI, DRIVE & ESCAPE HTML
// ==========================================

function tanggalConverter(UNIX_timestamp) {
  var a = new Date(UNIX_timestamp * 1000);
  var months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  var year = a.getFullYear();
  var month = months[a.getMonth()];
  var date = a.getDate();
  return date + '/' + month + '/' + year;
}

function jamConverter(UNIX_timestamp) {
  var a = new Date(UNIX_timestamp * 1000);
  var hour = a.getHours();
  var min = a.getMinutes();
  var sec = a.getSeconds();
  return hour + ':' + min + ':' + sec;
}

function escapeHtml(text) {
  var map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return String(text).replace(/[&<>"']/g, function(m) {
    return map[m];
  });
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function sanitizeFilePart(str) {
  return String(str || "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120) || "file";
}

function extractDriveFolderId(input) {
  var raw = String(input || "").trim();
  if (!raw) return "";
  var match = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) return match[1];
  return raw;
}

function getOrCreateSubFolder(parentFolder, folderName) {
  var safeName = sanitizeFilePart(folderName) || "Umum";
  var iter = parentFolder.getFoldersByName(safeName);
  return iter.hasNext() ? iter.next() : parentFolder.createFolder(safeName);
}

function resolveTargetDriveFolder(folderId, folderName) {
  var targetId = extractDriveFolderId(folderId) || extractDriveFolderId(DEFAULT_PHOTO_FOLDER_ID);
  if (targetId) {
    try {
      return DriveApp.getFolderById(targetId);
    } catch (e) {
      Logger.log("Folder ID tidak bisa diakses, fallback ke nama folder: " + e.toString());
    }
  }

  var targetName = String(folderName || DEFAULT_PHOTO_FOLDER_NAME).trim() || DEFAULT_PHOTO_FOLDER_NAME;
  var iter = DriveApp.getFoldersByName(targetName);
  if (iter.hasNext()) {
    return iter.next();
  }
  return DriveApp.createFolder(targetName);
}

function handleUploadSitePhoto(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    var base64Data = String(payload.base64 || "").trim();
    if (!base64Data) {
      return jsonResponse({ ok: false, error: "Data foto (base64) kosong" });
    }

    var match = base64Data.match(/^data:([^;]+);base64,(.+)$/);
    var mimeType = (match && match[1]) || String(payload.mimeType || "image/jpeg").trim();
    var cleanBase64 = match ? match[2] : base64Data;

    var ext = mimeType.indexOf("png") !== -1 ? "png" : mimeType.indexOf("webp") !== -1 ? "webp" : "jpg";
    var safeSiteId = sanitizeFilePart(payload.siteId || payload.siteUid || "SITE");
    var safeSiteName = sanitizeFilePart(payload.siteName || "Site").slice(0, 40);
    var safeCategory = sanitizeFilePart(payload.category || "Kondisi_Tower");
    var stamp = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyyMMdd_HHmmss");

    var fileName = payload.fileName
      ? sanitizeFilePart(payload.fileName)
      : safeSiteId + "_" + safeSiteName + "_" + safeCategory + "_" + stamp + "." + ext;

    var bytes = Utilities.base64Decode(cleanBase64);
    var blob = Utilities.newBlob(bytes, mimeType, fileName);

    var rootFolder = resolveTargetDriveFolder(payload.folderId, payload.folderName);
    var subFolderName = safeSiteId + "_" + safeSiteName;
    var siteFolder = getOrCreateSubFolder(rootFolder, subFolderName);

    var file = siteFolder.createFile(blob);
    file.setDescription(
      "Site: " + (payload.siteName || "-") +
      " | Site ID: " + (payload.siteId || "-") +
      " | PRT: " + (payload.prtId || "-") +
      " | Kategori: " + (payload.category || "-")
    );

    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (_) {}

    var fileId = file.getId();
    var viewUrl = "https://drive.google.com/file/d/" + fileId + "/view?usp=drivesdk";
    var thumbUrl = "https://drive.google.com/thumbnail?id=" + fileId + "&sz=w800";

    return jsonResponse({
      ok: true,
      fileId: fileId,
      fileName: file.getName(),
      folderId: rootFolder.getId(),
      folderName: rootFolder.getName(),
      subFolderName: siteFolder.getName(),
      viewUrl: viewUrl,
      thumbUrl: thumbUrl
    });
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// 5. WEBHOOK, JSON ENDPOINT & ROUTING BOT TELEGRAM
// ==========================================

function ambilSemuaSiteJson() {
  var sheet = SpreadsheetApp.openById(sheetID).getSheetByName(sheetName);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  var data = sheet.getRange(1, 1, lastRow, headerKolom.length).getValues();
  var hasil = [];

  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    if (String(row[8]).toLowerCase() === "latitude") continue;

    var rawLat = String(row[8]).replace(",", ".").trim();
    var rawLon = String(row[9]).replace(",", ".").trim();
    var lat = parseFloat(rawLat);
    var lon = parseFloat(rawLon);

    var siteId = row[5] ? String(row[5]).trim() : "";
    var siteName = row[6] ? String(row[6]).trim() : "";

    if (!siteId && !siteName && (isNaN(lat) || isNaN(lon))) continue;

    hasil.push({
      no: row[3] ? String(row[3]).trim() : "",
      prt_id: row[4] ? String(row[4]).trim() : "-",
      site_id: siteId || "-",
      site_name: siteName || "Tanpa Nama",
      nama_tenant: row[7] ? String(row[7]).trim() : "-",
      lat: isNaN(lat) ? null : lat,
      lng: isNaN(lon) ? null : lon,
      tenant: row[10] ? String(row[10]).trim() : "-",
      plan_pm: row[11] ? String(row[11]).trim() : "-",
      kode_padlock: row[12] ? String(row[12]).trim() : "-",
      tower_type: row[13] ? String(row[13]).trim() : "-",
      pic_area: row[14] ? String(row[14]).trim() : "-",
      tim_patrol: row[15] ? String(row[15]).trim() : "-",
      total_height: row[16] ? String(row[16]).trim() : "-",
      status_perkuatan: row[17] ? String(row[17]).trim() : "-",
      site_type: row[18] ? String(row[18]).trim() : "-"
    });
  }

  return hasil;
}

function updateSiteContactInSheet(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    var sheet = SpreadsheetApp.openById(sheetID).getSheetByName(sheetName);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2) {
      return { ok: false, error: "Sheet kosong" };
    }

    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0].map(function(h) {
      return String(h || "").trim().toLowerCase().replace(/\s+/g, "_");
    });

    var siteIdCol = headers.indexOf("site_id");
    var prtIdCol = headers.indexOf("protelindo_site_id");
    if (prtIdCol === -1) prtIdCol = headers.indexOf("prt_id");
    var siteNameCol = headers.indexOf("site_name");
    var patrolCol = headers.indexOf("tim_patrol");

    if (siteIdCol === -1) siteIdCol = 5;
    if (prtIdCol === -1) prtIdCol = 4;
    if (siteNameCol === -1) siteNameCol = 6;
    if (patrolCol === -1) patrolCol = 15;

    var targetSiteId = String(payload.site_id || "").trim();
    var targetPrtId = String(payload.prt_id || "").trim();
    var targetSiteName = String(payload.site_name || "").trim();
    var targetRow = -1;

    for (var r = 1; r < values.length; r++) {
      var rowSiteId = String(values[r][siteIdCol] || "").trim();
      var rowPrtId = String(values[r][prtIdCol] || "").trim();
      var rowSiteName = String(values[r][siteNameCol] || "").trim();

      if (
        (targetSiteId && targetSiteId !== "-" && rowSiteId === targetSiteId) ||
        (targetPrtId && targetPrtId !== "-" && rowPrtId === targetPrtId) ||
        (targetSiteName && rowSiteName === targetSiteName)
      ) {
        targetRow = r + 1;
        break;
      }
    }

    if (targetRow === -1) {
      return { ok: false, error: "Baris site tidak ditemukan di sheet " + sheetName };
    }

    if (payload.timPatrol !== undefined) {
      sheet.getRange(targetRow, patrolCol + 1).setValue(String(payload.timPatrol).trim());
    }

    return {
      ok: true,
      row: targetRow,
      col: patrolCol + 1,
      site_id: targetSiteId,
      tim_patrol: String(payload.timPatrol || "").trim()
    };
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  var action = e && e.parameter ? String(e.parameter.action || "").trim() : "";

  if (action === "sites") {
    var sites = ambilSemuaSiteJson();
    return jsonResponse({
      ok: true,
      updatedAt: new Date().toISOString(),
      total: sites.length,
      data: sites
    });
  }

  return HtmlService.createHtmlOutput("Hey there! Datasite IFORTE Bot is active.");
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: "Empty POST payload" });
    }

    var body = JSON.parse(e.postData.contents);

    // 0. Endpoint upload foto site ke Google Drive
    if (body && body.action === "upload_site_photo") {
      return handleUploadSitePhoto(body);
    }

    // 1. Endpoint dari Web App (update Tim Patrol / kontak site)
    if (body && body.action === "update_site_contact") {
      var resUpdate = updateSiteContactInSheet(body);
      return jsonResponse(resUpdate);
    }

    // 2. Webhook Telegram Bot
    if (body && body.message) {
      var update = body;
      var bot = new Bot(token, update);

      if (update.message.location) {
        var lat = update.message.location.latitude;
        var lon = update.message.location.longitude;

        bot.replyToSender("🔍 <i>Sedang mencari 5 site iForte terdekat dan menghitung rute perjalanan...</i>");

        var terdekat = cariSiteTerdekat(lat, lon);
        if (terdekat.length === 0) {
          bot.replyToSender("⚠️ Data koordinat site tidak ditemukan pada sheet <b>" + sheetName + "</b>.");
          return jsonResponse({ ok: true });
        }

        var hasilPesan = formatDenganGemini(lat, lon, terdekat);
        bot.replyToSender(hasilPesan);
        return jsonResponse({ ok: true });
      }

      if (update.message.text) {
        if (
          update.message.reply_to_message &&
          update.message.reply_to_message.text &&
          update.message.reply_to_message.text.trim().toLowerCase() === "masukan site iforte yang terdekat"
        ) {
          prosesCariSiteTerdekatDariSite(bot, update.message.text);
          return jsonResponse({ ok: true });
        }

        var bus = new CommandBus();

        bus.on(/\/start/i, function() {
          this.replyToSender(
            "<b>Selamat Datang, Perkenalkan Saya Datasite IFORTE 😀</b>\n\n" +
            "Anda dapat mengirim <b>Share Location</b> (📎 > Location) kapan saja untuk mencari 5 site terdekat, atau ketik /help untuk melihat perintah lainnya."
          );
        });

        bus.on(/^[\/!]test/i, function() {
          this.replyToSender("<b>Aman Terkendali 😉</b>");
        });

        bus.on(/^[\/!]format/i, function() {
          this.replyToSender(
            "<b>/No :</b>\n" +
            "<b>Protelindo Site ID :</b>\n" +
            "<b>Site ID :</b>\n" +
            "<b>Site Name :</b>\n" +
            "<b>Name Tenant :</b>\n" +
            "<b>Latitude :</b>\n" +
            "<b>Longitude :</b>\n" +
            "<b>Tenant :</b>\n" +
            "<b>Plan PM :</b>\n" +
            "<b>Kode Padlock :</b>\n" +
            "<b>Type Tower :</b>\n" +
            "<b>Pic Area :</b>\n" +
            "<b>Tim Patrol :</b>\n" +
            "<b>Total Height :</b>\n" +
            "<b>Status Perkuatan :</b>\n" +
            "<b>Site Type :</b>"
          );
        });

        bus.on(/^[\/!]hallo/i, function() {
          this.replyToSender("<b>Hallo Kak Semoga Harimu Menyenangkan 🥰</b>");
        });

        bus.on(/^[\/!]carisite(?:\s+(.+))?$/i, function(keyword) {
          prosesCariSiteTerdekatDariSite(this, keyword);
        });

        bus.on(/^[\/!]cari(?:\s+(.+))?$/i, function(keyword) {
          var teks = handleCari(keyword);
          this.replyToSender(teks);
        });

        bus.on(/^[\/!]riwayat(?:\s+(\d+))?$/i, function(jumlah) {
          var teks = handleRiwayat(jumlah);
          this.replyToSender(teks);
        });

        bus.on(/^[\/!]help/i, function() {
          this.replyToSender(
            "<b>📋 Daftar Perintah Datasite IFORTE:</b>\n\n" +
            "📍 <b>Kirim Lokasi (Share Location)</b> - Cari 5 site terdekat dari lokasi GPS Anda\n" +
            "🏢 /carisite - Cari 5 site terdekat dari site tertentu (pop-up masukan site)\n" +
            "📝 /format - Lihat format input data baru\n" +
            "🔍 /cari &lt;kata kunci&gt; - Cari data site di database\n" +
            "🗂️ /riwayat [jumlah] - Lihat data terakhir (maks " + maxRiwayat + ")\n" +
            "✅ /test - Cek status bot aktif\n" +
            "👋 /hallo - Sapa bot"
          );
        });

        bus.on(validasiData, function() {
          var rtext = breakData(update);
          this.replyToSender(rtext);
        });

        bot.register(bus);
        bot.process();
      }
    }

    return jsonResponse({ ok: true });
  } catch (err) {
    Logger.log("Error di doPost: " + err.toString());
    return jsonResponse({ ok: false, error: err.toString() });
  }
}

function setWebhook() {
  var bot = new Bot(token, {});
  var result = bot.request('setWebhook', {
    url: webAppURL
  });
  Logger.log(ScriptApp.getService().getUrl());
  Logger.log(result);
}

// ==========================================
// 6. CLASS BOT & COMMANDBUS
// ==========================================

function Bot(token, update) {
  this.token = token;
  this.update = update;
  this.handlers = [];
}

Bot.prototype.register = function(handler) {
  this.handlers.push(handler);
};

Bot.prototype.process = function() {
  for (var i in this.handlers) {
    var event = this.handlers[i];
    var result = event.condition(this);
    if (result) {
      return event.handle(this);
    }
  }
};

Bot.prototype.request = function(method, data) {
  var options = {
    'method': 'post',
    'contentType': 'application/json',
    'payload': JSON.stringify(data),
    'muteHttpExceptions': true
  };

  var response = UrlFetchApp.fetch('https://api.telegram.org/bot' + this.token + '/' + method, options);

  if (response.getResponseCode() == 200) {
    return JSON.parse(response.getContentText());
  } else {
    Logger.log("Telegram API Error (" + method + "): " + response.getContentText());
  }

  return false;
};

Bot.prototype.replyToSender = function(text) {
  var payload = {
    'chat_id': this.update.message.chat.id,
    'parse_mode': 'HTML',
    'reply_to_message_id': this.update.message.message_id,
    'disable_web_page_preview': true,
    'text': text
  };

  var res = this.request('sendMessage', payload);

  if (!res) {
    delete payload.parse_mode;
    return this.request('sendMessage', payload);
  }
  return res;
};

Bot.prototype.replyWithForceReply = function(text) {
  return this.request('sendMessage', {
    'chat_id': this.update.message.chat.id,
    'reply_to_message_id': this.update.message.message_id,
    'text': text,
    'reply_markup': {
      'force_reply': true,
      'selective': true,
      'input_field_placeholder': 'Ketik Site ID atau Site Name...'
    }
  });
};

function CommandBus() {
  this.commands = [];
}

CommandBus.prototype.on = function(regexp, callback) {
  this.commands.push({ 'regexp': regexp, 'callback': callback });
};

CommandBus.prototype.condition = function(bot) {
  return bot.update.message && bot.update.message.text && bot.update.message.text.charAt(0) === '/';
};

CommandBus.prototype.handle = function(bot) {
  for (var i in this.commands) {
    var cmd = this.commands[i];
    var tokens = cmd.regexp.exec(bot.update.message.text);
    if (tokens != null) {
      return cmd.callback.apply(bot, tokens.splice(1));
    }
  }
  return bot.replyToSender(errorMessage);
};