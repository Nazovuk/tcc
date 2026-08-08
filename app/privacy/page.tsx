import { LegalPage } from "@/components/legal-page";

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy">
    <p>Last updated: 8 August 2026. Transformation Command Center (TCC) is a personal fitness tracker operated by Nazov Ventures.</p>
    <section><h2 className="text-lg font-bold text-white">Current data handling</h2><p>TCC keeps a local/offline copy of app state in the browser. When you sign in and Cloud Sync is available, user-owned programme, workout, progression, body-check-in and related account data may also be stored in TCC&apos;s configured cloud backend. Exported backups are files under your control on the device where you save them.</p></section>
    <section><h2 className="text-lg font-bold text-white">Authentication and AI</h2><p>Supabase processes account information needed to provide sign-in and cloud features. AI Coach is optional. When you configure a supported personal provider and explicitly run an AI feature, the consented data selected for that request is sent server-side to that provider. TCC CORE remains usable without AI.</p></section>
    <section><h2 className="text-lg font-bold text-white">Google Health</h2><p>Google Health is optional. After you explicitly connect and authorize it, TCC may process authorized Steps, Sleep, Resting Heart Rate and Weight data through the server-side Google Health integration. Credentials and tokens are handled server-side. These data are not a medical diagnosis or a deterministic recovery score.</p></section>
    <section><h2 className="text-lg font-bold text-white">Private progress photos</h2><p>Progress photos are private. When saved to a check-in, photo metadata is associated with your TCC data and image access uses authenticated server routes and private storage. Photos are not presented as public files.</p></section>
    <section><h2 className="text-lg font-bold text-white">Your choices</h2><p>You can manage connections, AI consent, check-ins, photos and exported backups in Settings. Account deletion, cloud data and browser-local data are separate controls; see the deletion instructions.</p></section>
    <section><h2 className="text-lg font-bold text-white">Contact</h2><p>For privacy questions, contact the TCC owner through the support contact published with the application. Replace this placeholder with a monitored contact address before public promotion.</p></section>
  </LegalPage>;
}
