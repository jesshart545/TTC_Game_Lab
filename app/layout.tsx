import type { Metadata } from "next";
import "./globals.css";
import "./fonts.css";
import "./feature.css";
import "./controls.css";
import "./folders.css";
import "./research.css";
import "./support.css";
import "./project/[id]/shell.css";
import HelpLink from '../components/HelpLink';
import FloatingFeedback from '../components/FloatingFeedback';
import PresenceHeartbeat from '../components/PresenceHeartbeat';

export const metadata: Metadata = {
  title: "TTCGameLab — AI Livestream Creative Studio",
  description: "Create interactive TikTok LIVE experiences with AI.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}<HelpLink/><FloatingFeedback/><PresenceHeartbeat/></body>
    </html>
  );
}
