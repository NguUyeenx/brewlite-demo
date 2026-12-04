import type { Metadata } from 'next';
import './globals.css';
import ServiceWorkerRegistration from '@/components/pwa/service-worker-registration';

export const metadata: Metadata = {
  title: 'BrewLite – Đặt cà phê nhận tại quầy',
  description: 'Ứng dụng đặt cà phê không dùng tiền mặt, tùy chỉnh món và theo dõi tiến độ tại quầy.',
  applicationName: 'BrewLite',
  manifest: '/manifest.webmanifest',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="bg-[#f6f4ee] font-[family-name:var(--font-sans)] text-[#18221b] antialiased">
        <ServiceWorkerRegistration />
        {children}
      </body>
    </html>
  );
}
