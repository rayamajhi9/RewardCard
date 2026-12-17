import Link from "next/link";
import { LoyaltyCard } from "@/components/loyalty-card";

export default function Home() {
  return (
    <main className="mx-auto grid min-h-screen max-w-5xl content-center items-center gap-12 px-6 py-16 md:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col gap-6">
        <p className="text-sm font-semibold text-accent">RewardCard</p>
        <h1 className="text-[40px] leading-[1.05] font-semibold tracking-tight sm:text-5xl" style={{ fontStretch: "85%" }}>
          Points on every bill, spent as a discount next time.
        </h1>
        <p className="max-w-md text-muted">
          A loyalty program for your shop or café. Customers join from a link on their phone, earn on what they pay, and unlock
          better rates the more they visit.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/dashboard" className="btn min-h-11 px-5">
            Sign in to your business
          </Link>
        </div>
        <p className="text-sm text-subtle">
          Customers: <Link href="/me" className="font-medium text-accent hover:underline">see all your cards</Link>,{" "}
          <Link href="/shops" className="font-medium text-accent hover:underline">find a shop</Link>, or open your shop&apos;s
          RewardCard link.
        </p>
      </div>
      <div aria-hidden className="mx-auto w-full max-w-sm rotate-[-2deg]">
        <LoyaltyCard shop="Your café" holder="Example card" points="1,240" worth="NPR 62.00" rate="20 pts = NPR 1.00" />
      </div>
    </main>
  );
}
