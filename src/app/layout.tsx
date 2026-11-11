import type { Metadata } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { ToastViewport } from '@/components/ui/overlay';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const grotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-grotesk', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'TRAЕ — Multi-Vendor Streetwear Marketplace', template: '%s · TRAЕ' },
  description:
    'A premium multi-vendor marketplace for Pakistani streetwear, oversized tees, hoodies and independent clothing brands.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable}`}>
      <body className="min-h-screen bg-ink-950 font-sans text-paper antialiased">
        {children}
        <ToastViewport />
      </body>
    </html>
  );
}
