import "./style.css";
import "./contacts.css";
import "./studio.css";
export const metadata = {
  title: "SideDoor · Outreach workspace",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
