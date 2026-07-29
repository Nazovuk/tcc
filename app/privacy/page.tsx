import { LegalPage } from "@/components/legal-page";

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy">
    <p>Last updated: 29 July 2026. Transformation Command Center (TCC) is a personal fitness tracker operated by Nazov Ventures.</p>
    <section><h2 className="text-lg font-bold text-white">Current data handling</h2><p>Workout, body measurement, check-in, photo, backup, and progression data remains in this browser's local storage. TCC does not upload this local programme data during Phase A.</p></section>
    <section><h2 className="text-lg font-bold text-white">Authentication</h2><p>If the owner enables Supabase sign-in, Google identity information needed to operate the account, such as email, display name, and avatar, may be processed by Supabase. Cloud workout synchronisation is not enabled yet.</p></section>
    <section><h2 className="text-lg font-bold text-white">Google Health</h2><p>Google Health is not connected in this phase. TCC does not request, collect, or process Google Health data.</p></section>
    <section><h2 className="text-lg font-bold text-white">Your choices</h2><p>You can export and restore browser-local data with JSON in Settings. Account deletion and browser-data clearing are separate actions; see the deletion instructions.</p></section>
    <section><h2 className="text-lg font-bold text-white">Contact</h2><p>For privacy questions, contact the TCC owner through the support contact published with the application. Replace this placeholder with a monitored contact address before public promotion.</p></section>
  </LegalPage>;
}
