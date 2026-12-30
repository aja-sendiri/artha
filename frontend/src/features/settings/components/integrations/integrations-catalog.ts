import { createEnumFilterParser } from '@/lib/url-state';

export const INTEGRATION_IDS = [
  'google-workspace',
  'gmail',
  'google-calendar',
  'webhook-telegram',
] as const;

export type IntegrationId = (typeof INTEGRATION_IDS)[number];

export const integrationConnectorParser = createEnumFilterParser(
  ['none', ...INTEGRATION_IDS] as const,
  'none',
);

export type IntegrationAvailability = 'available' | 'coming_soon';
export type IntegrationPermission = 'read' | 'approval';

export interface IntegrationToolSummary {
  readonly label: string;
  readonly description: string;
  readonly permission: IntegrationPermission;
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
    name: 'Google Drive, Sheets & Docs',
    provider: 'Google',
    category: 'Produktivitas',
    shortDescription: 'Tautkan file pilihan untuk dibaca dan diedit langsung lewat persetujuan.',
    fullDescription:
      'Tautkan spreadsheet dan dokumen Google pilihan Anda melalui Google Picker. Artha AI hanya memiliki akses ke file yang Anda pilih sendiri, dapat membaca isinya secara langsung, dan selalu meminta persetujuan manual sebelum mengubah file asli.',
    availability: 'available',
    accessSummary: 'OAuth 2.0 terbatas (Hanya file yang dipilih)',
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
      'Menautkan Google Sheets dan Google Docs pilihan Anda ke halaman Files.',
      'Membaca isi sel spreadsheet dan teks dokumen secara langsung di Chat AI.',
      'Mengajukan penambahan baris, pembaruan sel, atau revisi dokumen dengan pratinjau perubahan sebelum disetujui.',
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
        description: 'Wajib disetujui manual per draf dengan pratinjau diff (tanpa izin otomatis).',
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
    shortDescription: 'Jadwalkan pengingat restock, jatuh tempo faktur, dan pengiriman.',
    fullDescription:
      'Integrasi ini sedang disiapkan agar Artha AI dapat membantu menyusun pengingat operasional seperti jadwal restock, jatuh tempo tagihan, dan pengiriman pemasok langsung ke Google Calendar Anda.',
    availability: 'coming_soon',
    accessSummary: 'Segera hadir',
    keywords: ['calendar', 'kalender', 'jadwal', 'pengingat', 'google', 'event'],
    capabilities: [
      'Menjadwalkan pengingat jatuh tempo invoice dari draf yang sudah disetujui.',
      'Melihat jadwal pengiriman dan pengadaan mingguan langsung dari Chat AI.',
    ],
    examplePrompts: [],
    tools: [],
  },
  {
    id: 'webhook-telegram',
    name: 'Webhook & Telegram',
    provider: 'Pihak ketiga',
    category: 'Otomasi',
    shortDescription: 'Picu webhook atau kirim ringkasan otomatis ke bot Telegram Anda.',
    fullDescription:
      'Integrasi ini sedang disiapkan untuk menghubungkan hasil persetujuan atau ringkasan harian Artha ke sistem eksternal melalui webhook dan notifikasi bot Telegram.',
    availability: 'coming_soon',
    accessSummary: 'Segera hadir',
    keywords: ['webhook', 'telegram', 'bot', 'notifikasi', 'otomasi', 'api'],
    capabilities: [
      'Mengirim ringkasan operasional harian ke grup Telegram tim.',
      'Memicu endpoint webhook eksternal setelah draf disetujui.',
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
