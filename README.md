# Artha

*Copilot* operasional AI berbasis *Human-in-the-Loop* (HITL) untuk UMKM Indonesia yang dirancang untuk menyatukan dokumen/struk/PDF, inventaris, kontak, dan percakapan ke dalam alur persetujuan yang dapat ditinjau sebelum aksi dijalankan.

Proyek ini dikembangkan untuk cabang *Software Development* **Tech League 2026** (GDGoC IPB University) dengan tema *"Agentic Era: Human-AI Collaboration in the Digital Economy"*.

## Fitur Utama (*Key Features*)

- **Chat AI (agen):** agen memecah permintaan menjadi beberapa langkah, membaca produk, kontak, riwayat persetujuan, berkas, email, Google Workspace, dan Google Calendar lewat *tool calling*, bertanya balik saat data kurang, lalu menyusun draf aksi. Jawaban dikirim secara *streaming*, dilengkapi chip saran perintah cepat saat percakapan baru, daftar periksa *Rencana Kerja* (*task plan*), *Reasoning* dan *trace* / *chain-of-thought* yang dapat dibuka-tutup, kartu persetujuan HITL yang menempel di atas *composer* tanpa *badge* menunggu plus ringkasan satu baris untuk draf yang sudah diputuskan, pengelolaan sesi (sematkan, ganti nama, salin tautan, dan hapus permanen), pembatas perulangan (*loop guard*), serta pesan penutup jujur apabila batas langkah tercapai.
- **Persetujuan (*Human-in-the-Loop*):** pengguna meninjau, mengedit, menyetujui, atau menolak draf, serta menghapus draf berstatus menunggu atau ditolak. Tiga belas jenis aksi didukung: 6 aksi inti (pencatatan pembelian, pencatatan penjualan, penyesuaian stok, *purchase order*, tagihan, pesan tindak lanjut), 5 aksi Google Workspace (buat Google Sheets, tambah baris, ubah rentang, buat Google Docs, dan edit teks Google Docs), serta 2 aksi Google Calendar (buat *event* Google Calendar dan ubah *event* Google Calendar).
- **Empat mode izin agen:** Rencana (tanpa draf), Manual (bawaan, setiap draf menunggu persetujuan), Otomatis (menyetujui jenis aksi non-Google Workspace dan non-Google Calendar yang sudah diizinkan pengguna, dapat dicabut di Pengaturan > Workspace), dan Izinkan (menyetujui draf non-Google Workspace dan non-Google Calendar yang tidak terdeteksi duplikat). Aksi Google Workspace dan Google Calendar selalu meminta persetujuan manual.
- **Eksekusi setelah persetujuan:** *worker* mencatat transaksi, mengubah stok, mengirim email, atau menjalankan aksi Google Workspace dan Google Calendar, dengan percobaan ulang dan pencegahan eksekusi ganda.
- **Otomasi:** jadwalkan tugas agen berkala (`scheduled-tasks`) yang tetap menghasilkan draf untuk ditinjau.
- **Stok & Kontak:** tambah dan edit produk, stok, harga, pemasok, dan pelanggan yang dibaca agen. Setiap perubahan stok tercatat.
- **Files:** unggah PDF, XLSX, CSV, ZIP, teks, dan gambar dengan pemeriksaan isi serta batas ukuran, atau tautkan berkas lewat *Google Picker*. Foto nota dibaca oleh model AI bila `AI_VISION_MODEL` diisi.
- **Gmail, Google Workspace & Google Calendar:** hubungkan Gmail usaha untuk membaca pesan secara langsung lewat API saat diminta agen dan mengirim email yang disetujui, hubungkan Google Workspace (`drive.file`) untuk Google Sheets dan Google Docs, serta hubungkan Google Calendar (`calendar.events.owned`, `calendar.calendarlist.readonly`) untuk membaca kalender/acara dan menyusun draf *event* dengan persetujuan manual.
- **Notifikasi Telegram:** pasangkan akun Artha dengan bot Telegram resmi lewat tautan *deep-link* sekali pakai (`/start`, *nonce* di-*hash* SHA-256) dan *webhook* terverifikasi *secret token*. Notifikasi persetujuan dikirim satu arah per *workspace* yang dipilih dengan tombol *inline* menuju `/approvals?draft=<id>`.
- **Laporkan Bug:** halaman `/bug-report` (dari menu profil) menerima laporan *bug* dengan kategori wajib serta lampiran *screenshot* opsional (PNG/JPG/WebP, maks. 5 MB) melalui *dropzone* (klik, *drag-and-drop*, atau tempel `Ctrl+V`) dengan modal pratinjau gambar, menerbitkannya secara asinkron sebagai GitHub *issue* lewat *worker* (`bug_report_sync`), mengirim notifikasi email ke tim pengembang bila dikonfigurasi, serta menyediakan daftar "Laporan saya" dengan pencarian, filter status, dan tombol coba ulang.
- **Skills:** simpan instruksi kerja sendiri untuk dipakai agen di Chat AI.
- **Dashboard, Notifikasi, dan Riwayat:** ringkasan yang tata letaknya bisa diatur, notifikasi hasil aksi, *audit log* di Pengaturan, serta pintasan `Ctrl+Shift+B` / `Cmd+Shift+B` untuk membuka atau menutup *sidebar* (dilewati saat mengetik di kolom input atau *editor* teks).
- ***Workspace*:** pisahkan data setiap usaha atau cabang. Masuk dengan Google atau kode *OTP* email.

### Keterbatasan Saat Ini

- Produk dan kontak bisa ditambah dan diedit, tetapi belum bisa dihapus atau diimpor sekaligus.
- Agen tidak mengubah stok, mencatat transaksi, atau mengirim email secara langsung. Pada mode Otomatis dan Izinkan, draf dapat disetujui sistem tanpa konfirmasi per draf.

## *Tech Stack*

Versi eksak seluruh dependensi mengacu pada [backend/package.json](backend/package.json) dan [frontend/package.json](frontend/package.json).

- ***Runtime* & *Package Manager*:** Bun
- ***Backend*:** Hono, Zod, `@supabase/supabase-js`, TypeScript (`nodenext`), `bun test`
- ***Frontend*:** React, React Router, Vite+ (`vite-plus`, *bundler* & *lint-only* Oxlint), Tailwind CSS v4, `shadcn/ui` (`radix-ui`), `lucide-react`, `sonner`, `nuqs`, Zod, `bun test`
- **Basis Data, *Auth* & *Storage*:** Supabase (Postgres, Auth, Storage, Realtime)
- **AI & dokumen:** Vercel AI SDK (`ai`) dengan penyedia *OpenAI-compatible*, Google, atau Groq; `unpdf`, `exceljs`, `jszip`
- **Antrean kerja (*queue*):** tabel `job_queue` di Postgres dan *worker* Bun.
- **Email:** Resend API, Gmail API, dan `nodemailer`

## Prasyarat Sistem (*System Prerequisites*)

- **Bun** (diuji secara lokal pada `1.4.5`; `frontend/package.json` mencantumkan `packageManager: bun@1.4.0`).
- Proyek **Supabase** aktif: URL proyek, *service-role key*, *anon key*, URI *Session pooler* Postgres port `5432`, serta *login* Google dan *OTP* email yang diaktifkan di Supabase Auth.
- *API key* penyedia AI untuk Chat AI.
- Opsional: akun Resend atau Gmail pengirim (*App Password*), klien *OAuth* Google untuk Gmail/Google Workspace/Google Calendar, bot Telegram, serta *token* GitHub untuk sinkronisasi "Laporkan Bug".

## *Environment Variables*

Salin `.env.example` menjadi `.env` di masing-masing paket. Jangan pernah meng-*commit* berkas `.env` atau nilai rahasia ke repositori.

### `backend/.env` ([backend/.env.example](backend/.env.example))

Daftar lengkap beserta batas nilainya ada di [docs/backend.md](docs/backend.md#environment-variables).

- **Wajib:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (khusus server, melewati RLS), dan `DATABASE_URL` (dipakai API, *worker*, dan CLI migrasi).
- **Chat AI:** `AI_PROVIDER` (`openai-compatible`, `google`, atau `groq`), `AI_BASE_URL` (wajib untuk `openai-compatible`), `AI_API_KEY`, dan `AI_MODEL`.
- **Baca foto nota (opsional):** `AI_VISION_MODEL`, model dari penyedia yang sama yang bisa membaca gambar. Bila kosong, foto nota tidak dibaca.
- **Email (opsional):** `RESEND_API_KEY` dan `RESEND_FROM_EMAIL` (bawaan `notifications@tryartha.biz.id`) untuk email transaksional lewat Resend API, atau `GMAIL_USER` dan `GMAIL_APP_PASSWORD` sebagai cadangan SMTP Gmail bersama.
- **Hubungkan Gmail, Google Workspace & Google Calendar (opsional):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, dan `APP_ENCRYPTION_KEY`. Daftarkan `<FRONTEND_URL>/settings/gmail`, `<FRONTEND_URL>/settings/integrations/google`, dan `<FRONTEND_URL>/settings/integrations/google-calendar` sebagai *redirect URI*.
- **Notifikasi Telegram (opsional):** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, dan `TELEGRAM_WEBHOOK_SECRET` (khusus server) untuk *pairing* bot dan notifikasi persetujuan satu arah.
- **Laporkan Bug (opsional):** `GITHUB_TOKEN`, `GITHUB_BUG_REPOSITORY` (bawaan `aja-sendiri/artha`), `BUG_REPORT_NOTIFY_EMAIL` (dipisahkan koma), dan `BUG_REPORT_DAILY_LIMIT` (bawaan `10`, rentang `1..100`).
- **Punya nilai bawaan:** `PORT` (`3000`), `FRONTEND_URL` (`http://localhost:5173`), `AUTH_VERIFY_MODE` (`claims`), `AI_MAX_STEPS` (bawaan `8`, rentang `1..12`), `WORKER_POLL_INTERVAL_MS` (`1000`), `WORKER_LEASE_SECONDS` (`120`), `WORKER_CONCURRENCY` (`2`), `CHAT_DAILY_RUN_LIMIT` (`50`), dan `CHAT_BURST_RUN_LIMIT_PER_MIN` (`10`).

### `frontend/.env` ([frontend/.env.example](frontend/.env.example))

- `VITE_API_URL` - URL dasar API *backend* (bawaan `http://localhost:3000`).
- `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` - wajib untuk *login* dan pembaruan *realtime*.
- `VITE_GOOGLE_PROJECT_NUMBER` dan `VITE_GOOGLE_PICKER_API_KEY` (opsional) - untuk memilih berkas Google Drive lewat *Google Picker*.
- `VITE_SUPPORT_EMAIL` (opsional) - menampilkan alamat email kontak pada halaman `/terms` dan `/privacy` bila diisi.

## Panduan Memulai (*Getting Started*)

### 1. Jalankan *Backend* (`:3000`)

```bash
cd backend
cp .env.example .env
bun install
```

Isi `backend/.env`, lalu terapkan migrasi basis data dan jalankan server:

```bash
bun run migrate
bun run dev
```

### 2. Jalankan *Worker*

Buka terminal kedua. Tanpa *worker*, Chat AI tidak menjawab dan draf yang disetujui tidak dieksekusi.

```bash
cd backend
bun run worker
```

### 3. Jalankan *Frontend* (`:5173`)

Buka terminal ketiga dan isi `frontend/.env` sebelum menjalankan server.

```bash
cd frontend
cp .env.example .env
bun install
bun run dev
```

### 4. Verifikasi Lokal

```bash
cd backend && bun run test && bun run typecheck && bun run build
cd frontend && bun run test && bun run lint && bun run build
```

## Contoh Penggunaan (*Usage Example*)

1. Buka `http://localhost:5173`. Jika `NO_LOGIN_MODE=true` diatur pada `backend/.env`, aplikasi langsung membuka sesi akun demo asli tanpa layar *login* (klik **Keluar** lalu **Masuk kembali** untuk menguji ulang). Jika `NO_LOGIN_MODE=false`, masuk dengan Google, kode *OTP* email, atau **Masuk dengan kata sandi** (bila `VITE_ENABLE_PASSWORD_SIGN_IN=true`).
2. Buka **Files** dan unggah dokumen fiktif, misalnya daftar harga pemasok.
3. Buka **Chat AI**, lampirkan dokumen itu, lalu minta "Buatkan draf *purchase order* dari daftar ini".
4. Buka **Persetujuan** untuk memeriksa, mengedit, lalu menyetujui atau menolak draf. Menyetujui *purchase order* dapat mengirim email ke kontak pada draf, jadi gunakan alamat uji.
5. Lihat hasilnya di **Notifikasi** dan **Pengaturan > Riwayat**.

Selain `GET /api/health`, API membutuhkan *access token* Supabase. Data yang terikat *workspace* juga membutuhkan `X-Workspace-Id`:

```bash
curl -sS "http://localhost:3000/api/health"

curl -sS "http://localhost:3000/api/approvals?status=pending_review" \
  -H "Authorization: Bearer <access-token>" \
  -H "X-Workspace-Id: <workspace-uuid>"
```

Seluruh *endpoint* mengembalikan *envelope* `{ "success": true, "message": "...", "data": ... }` atau `{ "success": false, "message": "..." }`.

## Kredensial Demo & *Live Deployment* (*Demo Credentials*)

- ***Live URL*:** `[Akan diperbarui sebelum batas pengumpulan 6 Januari 2027]`
- **Akun Demo (data sintetis/fiktif saja):** `[Akan diperbarui sebelum batas pengumpulan; jangan cantumkan kredensial produksi]`

## Lisensi & Atribusi (*License & Acknowledgments*)

- **Lisensi:** Didistribusikan di bawah lisensi **ISC** oleh **aja-sendiri**. Lihat berkas [LICENSE](LICENSE).
- **Atribusi *Open-Source* & *Template*:** Dibangun di atas pustaka *open-source* yang tercantum pada [backend/package.json](backend/package.json) dan [frontend/package.json](frontend/package.json), serta primitif antarmuka dari `shadcn/ui` dan *font* `@fontsource-variable/geist`.
- **Transparansi Alat Bantu AI:** Penggunaan alat bantu AI dan atribusi lengkap dicatat secara berkelanjutan di [docs/competition.md](docs/competition.md) untuk disalin ke dokumen *submission* resmi (*Surat Pernyataan Orisinalitas*, *Proposal Teknis*, dan *Pitch Deck*).

## Indeks Dokumentasi

- [CODEBASE.md](CODEBASE.md) - Peta arsitektur dan indeks dokumen teknis
- [AGENTS.md](AGENTS.md) - Aturan kerja kontributor & *AI coding agent*
- [docs/backend.md](docs/backend.md) - Kontrak *backend* 6-file, *auth*/RLS, dan pola *testing*
- [docs/frontend.md](docs/frontend.md) - Kontrak *frontend feature-sliced*, `@/`, *theme*, dan performa React
- [docs/database.md](docs/database.md) - Migrasi, `service_role` *grants*, RLS, *Storage*, dan *Realtime*
- [docs/domain.md](docs/domain.md) - Aturan domain HITL dan keselarasan 4 kriteria agen AI
- [docs/quality.md](docs/quality.md) - Standar konsistensi, verifikasi *library*, dan *checklist* rilis
- [docs/competition.md](docs/competition.md) - Kepatuhan *Tech League 2026*, *code freeze*, dan log atribusi/AI
- [docs/research/agent-stack-best-practices.md](docs/research/agent-stack-best-practices.md) - Riset sumber primer stack AI, *queue*, dan *document parsing*
