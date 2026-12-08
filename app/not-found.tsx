import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found | CMCS",
};

export default function NotFound() {
  return (
    <main className="cmcs-not-found">
      <div className="cmcs-not-found__content">
        <img
          className="cmcs-not-found__logo"
          src="/assets/chinar-logo.png"
          alt="Chinar Media Consulting Services"
        />
        <p className="cmcs-not-found__code" aria-hidden="true">
          404
        </p>
        <h1>Page not found</h1>
        <p>We couldn&apos;t find the page you&apos;re looking for.</p>
        <Link className="cmcs-not-found__link" href="/">
          Return to CMCS
        </Link>
      </div>
    </main>
  );
}
