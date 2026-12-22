export default function PrivacyPolicy() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-12 text-sm text-gray-700">
      <h1 className="text-3xl font-bold text-gray-900 mb-2">Privacy Policy</h1>
      <p className="text-gray-500 mb-8">Last updated: December 22, 2026</p>

      <p className="mb-6">
        RM Roost is owned and operated by Rocky Mountain ATV Inc. ("RM Roost", "we", "our", or
        "us"), which runs the RM Roost mobile application and web platform. This policy explains
        what information we collect, how we use it, and your rights.
      </p>

      <h2 className="text-xl font-semibold text-gray-900 mt-8 mb-3">Information We Collect</h2>
      <ul className="list-disc pl-6 space-y-2 mb-6">
        <li><strong>Account information:</strong> name, email address and password.</li>
        <li><strong>Rider details:</strong> name, date of birth, phone, mailing address, emergency contact, AMA and club numbers, transponder numbers, bikes, sponsors, and any photos or bio you add.</li>
        <li><strong>Races:</strong> registrations, check-ins, lap times, results and standings.</li>
        <li><strong>Waivers:</strong> the signed waiver, the signer's name, email and signature, and the internet (IP) address and device type used to sign.</li>
        <li><strong>Payments:</strong> what you paid and for what. Card numbers go directly to Stripe, our payment processor; we don't receive or store them.</li>
        <li><strong>Location (rider app, only if you allow it):</strong> to check you in at the track, your position is sent to us to confirm you're there. To show races near you and to remind you when you arrive, it's used on your phone. To show the weather on the Home screen, your approximate location (rounded to about a kilometer, with nothing that identifies you) is sent to the U.S. National Weather Service.</li>
        <li><strong>Camera and live video:</strong> when you choose to broadcast.</li>
        <li><strong>AI assistant:</strong> what you ask our assistant, with the bike and racing details it needs to answer.</li>
        <li><strong>Device and usage:</strong> device type, operating system, push notification token, app error reports, and how many times our links to the Rocky Mountain ATV/MC store are used (a count, not who used them).</li>
        <li><strong>Text message (SMS) information:</strong> for RM Roost team members enrolled in support alerts, their mobile number, when they agreed to receive texts, and their replies.</li>
      </ul>

      <h2 className="text-xl font-semibold text-gray-900 mt-8 mb-3">How We Use Your Information</h2>
      <ul className="list-disc pl-6 space-y-2 mb-6">
        <li>To run your account, registrations, check-in, timing and results.</li>
        <li>To send receipts, race alerts and the emails you ask for.</li>
        <li>To show public results and standings.</li>
        <li>To give you store credits for racing, if you agree (see below).</li>
        <li>To keep the platform safe, fix problems and improve it.</li>
      </ul>

      <h2 className="text-xl font-semibold text-gray-900 mt-8 mb-3">Sharing of Information</h2>
      <p className="mb-3">We do not sell your personal information. We share it with:</p>
      <ul className="list-disc pl-6 space-y-2 mb-6">
        <li><strong>The club running an event you enter</strong>, including your contact and emergency details and signed waiver.</li>
        <li><strong>The Rocky Mountain ATV/MC store</strong>, only if you agree to store credits.</li>
        <li><strong>Companies that provide our services:</strong> hosting (Railway), payments (Stripe), email (Resend), text messages (Twilio), push notifications (Expo, Apple and Google) and the AI assistant (Anthropic).</li>
        <li><strong>Others when the law requires it.</strong></li>
      </ul>
      <p className="mb-6">
        Race results and standings are public: they show a rider's name, number, class and times, whatever
        their age. Racer profiles are public for adults and private for riders under 18; you can change
        either in the profile.
      </p>
      <p className="mb-6">
        We do not sell or share your SMS opt-in data or personal information with third parties
        for marketing purposes.
      </p>

      <h2 className="text-xl font-semibold text-gray-900 mt-8 mb-3">Store Credits</h2>
      <p className="mb-6">
        Riders can earn Rocky Mountain ATV/MC store credit for racing. To add it, the store needs the
        rider's name, mailing address and email. We send them only if the rider agrees or, for a rider
        under 18, their parent or legal guardian agrees. It's optional and doesn't affect racing. You can
        stop at any time on the Store credit page of your profile; we then send nothing more. To ask about
        details the store already has, contact us.
      </p>

      <h2 className="text-xl font-semibold text-gray-900 mt-8 mb-3">Push Notifications</h2>
      <p className="mb-6">
        If you grant permission, we send push notifications about events and results. You can
        disable notifications at any time in your device settings or in the app's Profile tab.
      </p>

      <h2 className="text-xl font-semibold text-gray-900 mt-8 mb-3">Text Messages (SMS)</h2>
      <p className="mb-3">
        RM Roost Support Alerts are text messages sent by Rocky Mountain ATV Inc. to RM Roost team
        members (developers and managers) who agreed in person to receive them. They report site
        issues escalated by RM Roost's support assistant and let the recipient approve or decline a
        proposed fix by replying. We use the mobile number only to send these alerts and to act on
        replies, and the record of consent only to show that the person agreed.
      </p>
      <p className="mb-6">
        Up to 8 messages per month; message and data rates may apply.
        Reply <strong>STOP</strong> to opt out or <strong>HELP</strong> for help. See our{" "}
        <a href="/terms" className="text-red-600 underline">Terms and Conditions</a>.
      </p>

      <h2 className="text-xl font-semibold text-gray-900 mt-8 mb-3">Data Retention</h2>
      <p className="mb-6">
        We keep your account data while your account is active. Race results, payment records and signed
        waivers may be kept longer, because clubs and the law need them. You can ask us to see, correct or
        delete your information, or use the <a href="/delete-account" className="text-red-600 underline">account deletion page</a>.
      </p>

      <h2 className="text-xl font-semibold text-gray-900 mt-8 mb-3">Children's Privacy</h2>
      <p className="mb-6">
        Riders of all ages race, so we hold details about children, including children under 13. A parent
        or legal guardian should register them and manage their profile from the parent's own account;
        children under 13 may not create an account. A parent or guardian can see, correct or delete their
        child's information, or stop us sharing it, by using the profile or contacting us.
      </p>

      <h2 className="text-xl font-semibold text-gray-900 mt-8 mb-3">Contact Us</h2>
      <p className="mb-6">
        Questions about this policy? Email us at{" "}
        <a href="mailto:support@rockymountainatv.com" className="text-red-600 underline">
          support@rockymountainatv.com
        </a>.
      </p>
    </div>
  );
}
