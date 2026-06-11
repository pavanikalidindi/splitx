import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import NavBar from '@/components/navbar';
import QueryProvider from '@/components/query-provider';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export const metadata: Metadata = {
  title: 'SplitX — Premium Expense Sharing',
  description:
    'Split expenses, track balances, and settle debts with friends easily. Experience SplitX, a modern glassmorphic and mobile-first Splitwise alternative.',
  keywords: ['Splitwise alternative', 'split bills', 'expense sharing', 'glassmorphism', 'group expenses', 'settle debts'],
  authors: [{ name: 'SplitX Team' }],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} dark h-full antialiased`}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" />
      </head>
      <body className="min-h-full flex flex-col bg-slate-950 text-slate-200 relative antialiased pb-24">
        {/* Glow Effects from User Template */}
        <div className="glow-orb w-[500px] h-[500px] bg-accent/20 top-[-100px] left-[-100px]" />
        <div className="glow-orb w-[600px] h-[600px] bg-emerald-500/10 bottom-[-200px] right-[-100px]" />
        <div className="glow-orb w-[400px] h-[400px] bg-purple-500/10 top-[40%] left-[50%] translate-x-[-50%]" />
        
        <QueryProvider>
          <NavBar />
          
          <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 relative z-10">
            {children}
          </main>
        </QueryProvider>
      </body>
    </html>
  );
}
