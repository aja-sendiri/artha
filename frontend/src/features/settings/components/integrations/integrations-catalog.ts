import { createEnumFilterParser } from '@/lib/url-state';

export const INTEGRATION_IDS = [
  'google-workspace',
  'gmail',
  'google-calendar',
  'telegram',
  'webhook',
] as const;

export type IntegrationId = (typeof INTEGRATION_IDS)[number];

export const GOOGLE_WORKSPACE_PRODUCT_IDS = ['drive', 'sheets', 'docs'] as const;
export type GoogleWorkspaceProductId = (typeof GOOGLE_WORKSPACE_PRODUCT_IDS)[number];

export const integrationConnectorParser = createEnumFilterParser(
  ['none', ...INTEGRATION_IDS] as const,
  'none',
);

export function resolveLegacyIntegrationConnector(
  raw: string | null,
): IntegrationId | null {
  if (raw === 'webhook-telegram') {
    return 'telegram';
  }
  return INTEGRATION_IDS.find((id) => id === raw) ?? null;
}

export type IntegrationAvailability = 'available' | 'coming_soon';
export type IntegrationPermission = 'read' | 'approval';

export interface IntegrationToolSummary {
  readonly label: string;
  readonly description: string;
  readonly permission: IntegrationPermission;
}

export interface GoogleWorkspaceProductItem {
  readonly id: GoogleWorkspaceProductId;
  readonly name: string;
  readonly shortDescription: string;
  readonly fullDescription: string;
  readonly capabilities: readonly string[];
  readonly examplePrompts: readonly string[];
  readonly tools: readonly IntegrationToolSummary[];
  readonly manageLink: { readonly to: string; readonly label: string };
}

export interface IntegrationCatalogItem {
  readonly id: IntegrationId;
  readonly name: string;
  readonly provider: string;
  readonly category: string;
  readonly shortDescription: string;
  readonly fullDescription: string;
  readonly availability: IntegrationAvailability;
  readonly accessSummary: string;
  readonly keywords: readonly string[];
  readonly capabilities: readonly string[];
  readonly examplePrompts: readonly string[];
  readonly tools: readonly IntegrationToolSummary[];
  readonly manageLink?: { readonly to: string; readonly label: string };
}

export const GOOGLE_WORKSPACE_PRODUCTS: readonly GoogleWorkspaceProductItem[] = [
  {
    id: 'drive',
    name: 'Google Drive',
    shortDescription: 'Tautkan file pilihan lewat Google Picker dengan izin terbatas.',
    fullDescription:
      'Menghubungkan Google Drive dengan cakupan drive.file sehingga Artha hanya dapat melihat file yang Anda pilih sendiri melalui Google Picker tanpa mengakses seluruh isi Drive Anda.',
    capabilities: [
      'Menautkan spreadsheet dan dokumen Google pilihan ke halaman Files pada workspace aktif.',
      'Menyinkronkan snapshot isi file secara otomatis agar konteks cepat tersedia di Chat AI.',
      'Memutuskan tautan file kapan saja tanpa menghapus file asli di Google Drive.',
    ],
    examplePrompts: [
      'Baca daftar Google Sheets dan Docs yang sudah saya tautkan',
      'Periksa status sinkronisasi file Google Drive saya',
    ],
    tools: [
      {
        label: 'Lihat file tertaut',
        description: 'Menampilkan daftar spreadsheet dan dokumen Google pada workspace aktif.',
        permission: 'read',
      },
    ],
    manageLink: { to: '/files', label: 'Kelola di Files' },
  },
  {
    id: 'sheets',
    name: 'Google Sheets',
    shortDescription: 'Baca sel langsung, tambah baris, ubah rentang, atau buat spreadsheet baru.',
    fullDescription:
      'Membaca isi spreadsheet tertaut secara langsung dari Google Sheets dan menyiapkan perubahan baris atau sel melalui draf Persetujuan manual dengan pratinjau sebelum diterapkan.',
    capabilities: [
      'Membaca rentang sel dan daftar tab spreadsheet secara langsung di Chat AI.',
      'Menyusun draf penambahan baris, pembaruan sel, atau pembuatan spreadsheet baru.',
      'Menerapkan perubahan ke file asli hanya setelah disetujui manual per draf.',
    ],
    examplePrompts: [
      'Baca tab rekap penjualan di Google Sheets yang sudah ditautkan',
      'Tambahkan catatan penjualan hari ini ke spreadsheet rekap',
      'Buat spreadsheet baru untuk rekap pengadaan bulan ini',
    ],
    tools: [
      {
        label: 'Baca Google Sheets',
        description: 'Membaca isi sel terbaru secara langsung dari spreadsheet tertaut.',
        permission: 'read',
      },
      {
        label: 'Buat atau ubah Google Sheets',
        description: 'Wajib disetujui manual per draf dengan pratinjau perubahan.',
        permission: 'approval',
      },
    ],
    manageLink: { to: '/files', label: 'Kelola di Files' },
  },
  {
    id: 'docs',
    name: 'Google Docs',
    shortDescription: 'Baca teks dokumen, revisi isi, atau buat dokumen operasional baru.',
    fullDescription:
      'Membaca teks terbaru dari dokumen Google Docs tertaut dan mengajukan revisi teks atau dokumen baru melalui draf Persetujuan manual agar isi asli selalu terkendali.',
    capabilities: [
      'Membaca isi dokumen SOP, kontrak, atau catatan pemasok secara langsung.',
      'Menyusun draf revisi teks atau pembuatan dokumen Google Docs baru.',
      'Menjaga revisi tetap aman karena setiap edit melalui halaman Persetujuan.',
    ],
    examplePrompts: [
      'Ringkas isi dokumen SOP pemasok yang sudah saya tautkan',
      'Perbarui bagian catatan pembayaran di dokumen Google Docs tertaut',
      'Buat dokumen baru untuk daftar periksa stok mingguan',
    ],
    tools: [
      {
        label: 'Baca Google Docs',
        description: 'Membaca teks dan nomor revisi terbaru dari dokumen tertaut.',
        permission: 'read',
      },
      {
        label: 'Buat atau edit Google Docs',
        description: 'Wajib disetujui manual per draf dengan pratinjau teks.',
        permission: 'approval',
      },
    ],
    manageLink: { to: '/files', label: 'Kelola di Files' },
  },
];

export const INTEGRATIONS_CATALOG: readonly IntegrationCatalogItem[] = [
  {
    id: 'gmail',
    name: 'Gmail',
    provider: 'Google',
    category: 'Komunikasi',
    shortDescription: 'Baca email masuk secara langsung dan kirim balasan lewat persetujuan.',
    fullDescription:
      'Hubungkan akun Gmail usaha Anda agar Artha AI dapat mencari dan membaca email masuk secara langsung saat diminta tanpa menyimpan salinan kotak masuk di server, serta mengirim email yang sudah Anda tinjau dan setujui.',
    availability: 'available',
    accessSummary: 'OAuth 2.0 (Baca langsung & kirim via persetujuan)',
    keywords: ['gmail', 'email', 'mail', 'surat', 'inbox', 'kotak masuk', 'pesan', 'google'],
    capabilities: [
      'Mencari dan membaca email masuk secara langsung saat Anda bertanya di Chat AI.',
      'Menyusun draf balasan atau email baru dengan format teks yang rapi.',
      'Mengirim email langsung dari alamat Gmail usaha Anda hanya setelah disetujui manual.',
    ],
    examplePrompts: [
      'Cari email terbaru dari pemasok yang membahas tagihan',
      'Ringkas email dengan lampiran dari minggu ini',
      'Siapkan draf email balasan konfirmasi pesanan ke pemasok',
    ],
    tools: [
      {
        label: 'Cari email masuk',
        description: 'Menampilkan pengirim, subjek, dan cuplikan singkat secara langsung.',
        permission: 'read',
      },
      {
        label: 'Baca isi email',
        description: 'Membaca isi lengkap pesan dan daftar lampirannya saat diminta.',
        permission: 'read',
      },
      {
        label: 'Kirim email atas nama Anda',
        description: 'Selalu melalui halaman Persetujuan sebelum benar-benar dikirim.',
        permission: 'approval',
      },
    ],
  },
  {
    id: 'google-workspace',
    name: 'Google Workspace',
    provider: 'Google',
    category: 'Produktivitas',
    shortDescription: 'Google Drive, Sheets, dan Docs dalam satu koneksi izin terbatas.',
    fullDescription:
      'Satu koneksi OAuth 2.0 terbatas (drive.file) untuk Google Drive, Google Sheets, dan Google Docs. Artha AI hanya mengakses file yang Anda pilih sendiri melalui Google Picker, lalu pilih layanan di bawah untuk melihat detail dan contoh prompt masing-masing.',
    availability: 'available',
    accessSummary: 'OAuth 2.0 terbatas (1 koneksi drive.file bersama)',
    keywords: [
      'google',
      'workspace',
      'drive',
      'sheets',
      'spreadsheet',
      'docs',
      'dokumen',
      'excel',
      'file',
    ],
    capabilities: [
      'Menghubungkan Google Drive, Sheets, dan Docs sekaligus dalam satu izin terbatas.',
      'Membaca isi sel spreadsheet dan teks dokumen secara langsung di Chat AI.',
      'Mengajukan perubahan file asli melalui draf Persetujuan manual tanpa izin otomatis.',
    ],
    examplePrompts: [
      'Baca daftar Google Sheets dan Docs yang sudah saya tautkan',
      'Tambahkan catatan penjualan hari ini ke spreadsheet rekap',
      'Perbarui bagian catatan pemasok di dokumen SOP yang ditautkan',
    ],
    tools: [
      {
        label: 'Lihat file tertaut',
        description: 'Menampilkan daftar spreadsheet dan dokumen pada workspace aktif.',
        permission: 'read',
      },
      {
        label: 'Baca Sheets & Docs',
        description: 'Membaca isi sel dan teks terbaru secara langsung dari Google.',
        permission: 'read',
      },
      {
        label: 'Buat atau ubah Sheets & Docs',
        description: 'Wajib disetujui manual per draf dengan pratinjau perubahan.',
        permission: 'approval',
      },
    ],
    manageLink: { to: '/files', label: 'Kelola di Files' },
  },
  {
    id: 'google-calendar',
    name: 'Google Calendar',
    provider: 'Google',
    category: 'Jadwal',
    shortDescription: 'Baca jadwal operasional dan ajukan pengingat restock lewat persetujuan.',
    fullDescription:
      'Hubungkan Google Calendar dengan izin terpisah agar Artha AI dapat membaca kalender Anda, lalu membuat atau memperbarui jadwal seperti restock, jatuh tempo tagihan, dan pengiriman pemasok hanya setelah Anda setujui secara manual.',
    availability: 'available',
    accessSummary: 'OAuth 2.0 terpisah (calendar.events.owned & daftar kalender)',
    keywords: ['calendar', 'kalender', 'jadwal', 'pengingat', 'agenda', 'google', 'event'],
    capabilities: [
      'Menampilkan daftar kalender dan jadwal operasional pada rentang waktu pilihan.',
      'Menyiapkan draf event baru atau pembaruan jadwal di zona waktu Asia/Jakarta (WIB).',
      'Membuat atau mengubah jadwal tanpa mengirim undangan otomatis hingga disetujui manual.',
    ],
    examplePrompts: [
      'Lihat jadwal pengiriman dan pengingat untuk minggu ini',
      'Buat pengingat jatuh tempo tagihan pemasok besok pukul 09.00 WIB',
      'Pindahkan jadwal evaluasi stok ke Jumat pukul 14.00 WIB',
    ],
    tools: [
      {
        label: 'Lihat daftar kalender',
        description: 'Membaca daftar kalender yang tersedia pada akun Google Anda.',
        permission: 'read',
      },
      {
        label: 'Baca jadwal kalender',
        description: 'Membaca event dalam rentang waktu tertentu secara langsung.',
        permission: 'read',
      },
      {
        label: 'Buat atau ubah jadwal',
        description: 'Wajib disetujui manual per draf (sendUpdates=none, tanpa izin otomatis).',
        permission: 'approval',
      },
    ],
  },
  {
    id: 'telegram',
    name: 'Telegram Bot',
    provider: 'Telegram',
    category: 'Notifikasi',
    shortDescription: 'Terima notifikasi draf persetujuan baru langsung ke Telegram Anda.',
    fullDescription:
      'Tautkan akun atau grup Telegram Anda ke bot resmi Artha melalui tautan sekali pakai. Telegram hanya mengirim notifikasi satu arah berisi tombol untuk membuka halaman Persetujuan, sehingga keputusan keuangan tetap dilakukan dengan aman di aplikasi Artha.',
    availability: 'available',
    accessSummary: 'Bot resmi Artha (notifikasi satu arah via deep link)',
    keywords: ['telegram', 'bot', 'notifikasi', 'alert', 'pesan', 'chat', 'grup'],
    capabilities: [
      'Menautkan chat pribadi atau grup Telegram dengan token sekali pakai berlaku 10 menit.',
      'Mengirim ringkasan saat draf baru masuk ke antrean Persetujuan.',
      'Menjaga keamanan finansial karena tombol hanya mengarah ke halaman Persetujuan di Artha.',
    ],
    examplePrompts: [],
    tools: [
      {
        label: 'Kirim notifikasi persetujuan',
        description: 'Notifikasi satu arah berisi ringkasan singkat dan tautan ke halaman Persetujuan.',
        permission: 'read',
      },
    ],
  },
  {
    id: 'webhook',
    name: 'Webhook',
    provider: 'Pihak ketiga',
    category: 'Otomasi',
    shortDescription: 'Picu endpoint HTTPS eksternal setelah draf disetujui atau dijalankan.',
    fullDescription:
      'Integrasi ini sedang disiapkan untuk mengirim payload bertanda tangan ke endpoint HTTPS eksternal atau sistem ERP/akuntansi Anda setelah aksi disetujui di Artha.',
    availability: 'coming_soon',
    accessSummary: 'Segera hadir',
    keywords: ['webhook', 'otomasi', 'api', 'http', 'erp', 'callback', 'integrasi'],
    capabilities: [
      'Mengirim event perubahan status draf ke endpoint HTTPS terdaftar.',
      'Memvalidasi keaslian permintaan dengan signature rahasia.',
    ],
    examplePrompts: [],
    tools: [],
  },
];

export function matchesIntegrationSearch(
  item: IntegrationCatalogItem,
  rawQuery: string,
): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (query === '') {
    return true;
  }
  const haystack = [
    item.name,
    item.provider,
    item.category,
    item.shortDescription,
    ...item.keywords,
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(query);
}
