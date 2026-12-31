import { ExternalLinkIcon } from 'lucide-react';
import { Link } from 'react-router';
import { env } from '@/config/env';
import {
  LEGAL_REPOSITORY_URL,
  LegalPageLayout,
  LegalSection,
} from '@/features/legal/components/legal-page-layout';

export function TermsContent() {
  return (
    <>
      <LegalSection number="1" title="Penerimaan Ketentuan dan Penggunaan Layanan">
        <p>
          Dengan mengakses atau masuk ke Artha, Anda menyetujui Syarat dan Ketentuan ini serta{' '}
          <Link
            to="/privacy"
            className="font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            Kebijakan Privasi
          </Link>{' '}
          kami. Apabila Anda tidak menyetujui bagian mana pun dari ketentuan ini, mohon hentikan
          penggunaan layanan.
        </p>
        <p>
          Artha disediakan sebagai asisten operasional berbasis kecerdasan buatan untuk membantu
          pemilik UMKM mengelola <em>workspace</em>, data produk dan kontak, berkas konteks,
          percakapan operasional, serta draf tindakan bisnis.
        </p>
      </LegalSection>

      <LegalSection number="2" title="Akun dan Keamanan">
        <p>
          Autentikasi pengguna dikelola melalui <em>Supabase Auth</em> menggunakan kode OTP{' '}
          <em>email</em> 6 digit atau masuk dengan <em>Google OAuth</em>. Anda bertanggung jawab
          menjaga kerahasiaan akses <em>email</em>, perangkat, serta sesi masuk yang digunakan untuk
          mengakses Artha.
        </p>
        <p>
          Anda wajib memberikan informasi akun yang akurat dan tidak membagikan kredensial atau kode
          verifikasi OTP kepada pihak lain. Aktivitas yang terjadi melalui sesi terautentikasi Anda
          menjadi tanggung jawab Anda sebagai pemilik akun.
        </p>
      </LegalSection>

      <LegalSection number="3" title="Workspace dan Data Bisnis">
        <p>
          Data operasional Artha dipisahkan per pengguna dan per <em>workspace</em>. Anda tetap
          memegang kendali atas data yang dimasukkan, termasuk catatan produk, kontak, draf
          transaksi, percakapan <em>chat</em>, serta berkas konteks yang diunggah.
        </p>
        <p>
          Anda bertanggung jawab memastikan setiap berkas atau dokumen yang diunggah tidak melanggar
          hukum, hak kekayaan intelektual, maupun privasi pihak ketiga, serta bebas dari konten
          berbahaya.
        </p>
      </LegalSection>

      <LegalSection number="4" title="Human-in-the-Loop dan Draf Aksi AI">
        <p>
          Artha menerapkan prinsip <em>Human-in-the-Loop</em> (HITL). Setiap aksi mutasi bisnis
          atau keuangan, seperti perubahan data, pengiriman pesan, atau eksekusi tindakan melalui
          alat bantu AI, disiapkan sebagai draf dan memerlukan persetujuan eksplisit Anda atau
          kebijakan izin aktif yang Anda atur sendiri.
        </p>
        <p>
          Respons AI dapat mengandung kekeliruan atau keterbatasan konteks. Anda bertanggung jawab
          meninjau rincian setiap draf aksi sebelum menyetujui maupun mengaktifkan otomatisasi apa
          pun.
        </p>
      </LegalSection>

      <LegalSection number="5" title="Integrasi Opsional dan Layanan Pihak Ketiga">
        <p>
          Anda dapat memilih untuk menghubungkan akun Gmail secara opsional melalui{' '}
          <em>Google OAuth</em> dengan izin baca kotak masuk (<em>gmail.readonly</em>) dan
          pengiriman <em>email</em> (<em>gmail.send</em>) untuk mendukung fitur terkait atas
          perintah dan persetujuan Anda.
        </p>
        <p>
          Anda juga dapat menghubungkan Google Workspace secara opsional melalui{' '}
          <em>Google OAuth</em> dan <em>Google Picker</em> dengan ruang lingkup akses terbatas (
          <em>drive.file</em>) sehingga Artha hanya dapat membaca atau memperbarui berkas Google
          Sheets dan Google Docs yang Anda pilih sendiri atau yang dibuat atas persetujuan Anda.
          Integrasi Google Calendar menggunakan otorisasi terpisah (<em>calendar.events.owned</em>{' '}
          dan <em>calendar.calendarlist.readonly</em>) di mana setiap pembuatan atau perubahan
          jadwal wajib disetujui secara manual tanpa pengiriman undangan otomatis.
        </p>
        <p>
          Integrasi Telegram Bot resmi Artha bersifat opsional untuk menerima notifikasi satu arah
          atas draf yang menunggu persetujuan dengan tautan kembali ke Artha; persetujuan aksi
          tetap dilakukan di aplikasi web. Notifikasi <em>email</em> sistem dapat dikirim melalui
          penyedia layanan <em>email</em> transaksional (seperti Resend atau SMTP yang
          dikonfigurasi pengelola server).
        </p>
        <p>
          Seluruh integrasi tersebut tidak wajib untuk menggunakan fitur inti Artha dan dapat
          diputus atau dicabut kapan saja melalui halaman Pengaturan aplikasi, pengaturan keamanan
          akun Google, maupun pengaturan bot di Telegram Anda.
        </p>
      </LegalSection>

      <LegalSection number="6" title="Batasan Layanan dan Perubahan Ketentuan">
        <p>
          Artha saat ini berada pada tahap pengembangan dan demonstrasi operasional UMKM. Layanan
          disediakan sebagaimana adanya untuk mendukung pengujian alur kerja dan sangat disarankan
          menggunakan data sintetis selama tahap demo atau evaluasi.
        </p>
        <p>
          Saran, ringkasan, atau draf yang dihasilkan oleh Artha tidak menggantikan nasihat hukum,
          pajak, keuangan, maupun akuntansi dari profesional berlisensi. Kami dapat memperbarui
          ketentuan ini sewaktu-waktu seiring perkembangan fitur, dengan memperbarui tanggal di
          bagian atas halaman ini.
        </p>
      </LegalSection>

      <LegalSection number="7" title="Kontak Pengelola">
        <p>
          {env.supportEmail !== null ? (
            <>
              Pertanyaan, laporan kendala, atau masukan terkait ketentuan layanan dapat disampaikan
              melalui <em>email</em>{' '}
              <a
                href={`mailto:${env.supportEmail}`}
                className="font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {env.supportEmail}
              </a>
              , melalui halaman <em>Laporkan Bug</em> di dalam aplikasi Artha setelah masuk ke akun
              Anda, atau melalui repositori resmi GitHub pengelola di{' '}
            </>
          ) : (
            <>
              Saat ini Artha tidak menampilkan alamat <em>email</em> legal terpisah di repositori
              publik. Pertanyaan, laporan kendala, atau masukan terkait ketentuan layanan dapat
              disampaikan melalui halaman <em>Laporkan Bug</em> di dalam aplikasi Artha setelah masuk
              ke akun Anda, atau melalui repositori resmi GitHub pengelola di{' '}
            </>
          )}
          <a
            href={LEGAL_REPOSITORY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <span>aja-sendiri/artha</span>
            <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
          </a>
          .
        </p>
      </LegalSection>
    </>
  );
}

export function TermsPage() {
  return (
    <LegalPageLayout activeDocument="terms">
      <TermsContent />
    </LegalPageLayout>
  );
}
