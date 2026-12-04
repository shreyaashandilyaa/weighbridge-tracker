import './globals.css';

export const metadata = { title: 'Weighbridge Tracker', description: 'Daily weighbridge entries, dispatch and hopper totals.' };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#0f3d3a' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
