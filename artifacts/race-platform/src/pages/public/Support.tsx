const EMAIL = "support@rockymountainatv.com";

const QUESTIONS: Array<[string, React.ReactNode]> = [
  ["I can't sign in", <>Tap <strong>Forgot password?</strong> on the sign-in screen and we'll email you a link. Use the email you register for races with. If nothing arrives, check your spam folder, then email us.</>],
  ["I don't see my races or results", <>Your races are matched by email. Check that you signed in with the same email you used to register. If a club typed it differently, ask the club to correct it.</>],
  ["I need a refund, or to change my class", <>The club running the race handles entries and refunds. Contact them first. The event page names the club, with a link to its website if it has one.</>],
  ["My lap times or results look wrong", <>Ask the club's scorer. They can correct laps and results for their event.</>],
  ["Quick Check-In isn't working", <>It only works at events that offer it, close to the track, with location turned on for RM Roost. You can always check in with the club at the track.</>],
  ["Another rider's photo, bio or video isn't OK", <>In the app, open their profile and tap the <strong>•••</strong> button to report or block them. You can also email us.</>],
  ["I want to turn off Rocky's AI", <>In the app, open <strong>Profile</strong> and tap <strong>Rocky's AI</strong>.</>],
  ["I want to delete my account", <>Use the <a href="/delete-account" className="text-red-600 underline">account deletion page</a>, or <strong>Profile → Delete account</strong> in the app.</>],
];

/** Help and contact details. The App Store listing's Support URL points here, so keep it public. */
export default function Support() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-12 text-gray-700">
      <h1 className="text-3xl font-bold text-gray-900 mb-2">RM Roost Support</h1>
      <p className="mb-6">Help with the RM Roost rider app and website.</p>

      <div className="rounded-lg border border-gray-200 bg-gray-50 p-5 mb-10">
        <h2 className="text-xl font-semibold text-gray-900 mb-1">Contact us</h2>
        <p>
          Email <a href={`mailto:${EMAIL}?subject=RM%20Roost%20support`} className="text-red-600 underline break-all">{EMAIL}</a>.
          Tell us the email on your account, the event if it's about a race, and what happened.
        </p>
      </div>

      <h2 className="text-xl font-semibold text-gray-900 mb-4">Common questions</h2>
      <dl className="space-y-5">
        {QUESTIONS.map(([question, answer]) => (
          <div key={question}>
            <dt className="font-semibold text-gray-900">{question}</dt>
            <dd className="mt-1">{answer}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-10 text-sm text-gray-500">
        RM Roost is run by Rocky Mountain ATV Inc. See our{" "}
        <a href="/privacy" className="text-red-600 underline">Privacy Policy</a> and{" "}
        <a href="/terms" className="text-red-600 underline">Terms and Conditions</a>.
      </p>
    </div>
  );
}
