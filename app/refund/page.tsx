import type { Metadata } from "next";

export const metadata: Metadata = { title: "Refund Policy" };

export default function RefundPage() {
  return <main className="mx-auto max-w-3xl space-y-5 px-5 py-12 leading-relaxed">
    <h1 className="text-3xl font-semibold">Refund Policy</h1>
    <p>You may request a refund for your first Loophole subscription charge within seven calendar days of payment. Submit the request through the support link in your Paddle receipt or at <a className="underline" href="https://paddle.net/">Paddle support</a>. Have your order reference and purchase email ready.</p>
    <p>Paddle is the merchant of record and processes refunds for Paddle purchases. Paddle’s <a className="underline" href="https://www.paddle.com/legal/refund-policy">refund policy</a> and applicable statutory rights also apply, including any longer withdrawal period available to you.</p>
    <p>To stop future charges, cancel through Manage Subscription in Loophole or the link in your Paddle receipt. Cancellation generally takes effect when the current billing period ends. To request a refund for a charge, contact Paddle separately.</p>
  </main>;
}
