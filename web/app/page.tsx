import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-6 py-20">
      <div>
        <p className="text-sm font-medium uppercase tracking-widest text-emerald-700">RewardCard</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">Loyalty points for your shop</h1>
        <p className="mt-4 text-stone-600">
          Customers earn points on every bill and spend them as a discount. Better rates unlock as they spend
          more and visit more often.
        </p>
      </div>
      <div className="flex gap-3">
        <Link href="/dashboard" className="btn">
          Business sign in
        </Link>
      </div>
      <p className="text-sm text-stone-500">
        Customers: open your shop&apos;s RewardCard link to see your points.
      </p>
    </main>
  );
}
