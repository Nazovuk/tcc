import { LegalPage } from "@/components/legal-page";

export default function TermsPage() {
  return <LegalPage title="Terms of Use">
    <p>Last updated: 8 August 2026. TCC is a personal fitness tracking tool provided by Nazov Ventures.</p>
    <section><h2 className="text-lg font-bold text-white">Personal use</h2><p>Use TCC for personal tracking and planning. Training suggestions, estimated calories, and progress indicators are informational and are not medical advice.</p></section>
    <section><h2 className="text-lg font-bold text-white">Your responsibility</h2><p>Exercise within your capabilities and seek qualified medical or coaching advice where appropriate. Local/offline data and exported backup files remain your responsibility. Cloud Sync is an additional account-backed copy when available and enabled.</p></section>
    <section><h2 className="text-lg font-bold text-white">Accounts and optional connections</h2><p>Google sign-in establishes a TCC identity through Supabase. When Cloud Sync is available, selected TCC data may be stored in the configured cloud backend. Google Health and AI Coach are optional connections that require their own authorization or provider configuration and explicit user action.</p></section>
    <section><h2 className="text-lg font-bold text-white">Changes</h2><p>The owner may update TCC and these terms as its features develop. Material data-handling changes will be reflected in the privacy policy.</p></section>
  </LegalPage>;
}
