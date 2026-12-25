/** The idea of Njire in one picture: the agent sells, then stops and asks the owner. */
export function Conversation() {
  const them = "w-fit max-w-[85%] rounded-xl rounded-bl-sm bg-forest-raised px-4 py-2.5 text-white";
  return (
    <figure className="text-[0.9375rem]">
      <ol className="space-y-2.5">
        <li className={them}>How much is the green gown?</li>
        <li className="ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-brand-soft px-4 py-2.5 text-ink">It’s ₦40,000. Which size do you wear?</li>
        <li className={them}>Size M. Send your account details</li>
        <li className="!mt-6 rounded-lg bg-surface p-5 text-ink">
          <p className="font-semibold">Chioma is ready to pay</p>
          <p className="mt-1 text-muted">1 × Green gown, size M</p>
          <p className="mt-3 flex justify-between border-t border-dashed border-line pt-3 text-lg font-semibold">
            <span>Customer pays</span>
            <span>₦42,000</span>
          </p>
          <p aria-hidden className="mt-4 flex gap-2">
            <span className="rounded-md bg-brand px-3.5 py-1.5 font-medium text-white">Approve</span>
            <span className="rounded-md border border-line px-3.5 py-1.5 font-medium">Decline</span>
          </p>
        </li>
      </ol>
      <figcaption className="mt-4 text-forest-text">Example: nothing is sent to the customer until the owner approves.</figcaption>
    </figure>
  );
}
