import { lazy, Suspense } from "react";
import {Navigate, Route, Routes} from "react-router-dom";
import Preloader from "@/components/preloader";
import RequireAuth from "@/components/require-auth";
import RootLayout from "@/root-layout";

const HomePage = lazy(() => import("@/pages/public/home-page"));
const AboutPage = lazy(() => import("@/pages/public/about-page"));
const ContactPage = lazy(() => import("@/pages/public/contact-page"));
const FaqPage = lazy(() => import("@/pages/public/faq-page"));
const NewsPage = lazy(() => import("@/pages/public/news-page"));
const QuotePage = lazy(() => import("@/pages/public/quote-page"));
const CalculateDutyPage = lazy(() => import("@/pages/public/calculate-duty"));
const ServicesPage = lazy(() => import("@/pages/public/services-page"));
const TrackingPage = lazy(() => import("@/pages/public/tracking-page"));
const VerifyPage = lazy(() => import("@/pages/public/verify-page"));
const TermsPage = lazy(() => import("@/pages/public/terms"));
const PrivacyPage = lazy(() => import("@/pages/public/privacy"));
const CareersPage = lazy(() => import("@/pages/public/careers"));
const CompliancePage = lazy(() => import("@/pages/public/compliance"));
const AudiencePage = lazy(() => import("@/pages/public/audience"));
const HowItWorksPage = lazy(() => import("@/pages/public/how-it-work"));

const LoginPage = lazy(() => import("@/pages/auth/login"));
const ForgotPasswordPage = lazy(() => import("@/pages/auth/forgot-password"));
const ResetPasswordPage = lazy(() => import("@/pages/auth/reset-password"));
const RegisterPage = lazy(() => import("@/pages/auth/register"));
const LogoutPage = lazy(() => import("@/pages/auth/logout"));
const SessionManagementPage = lazy(() => import("@/pages/profile/sesssion-management"));
const ChangePasswordPage = lazy(() => import("@/pages/profile/change-password"));
const MfaSetupPage = lazy(() => import("@/pages/auth/mfa-setup"));
const MfaChallengePage = lazy(() => import("@/pages/auth/mfa-challenge"));
const OtpPage = lazy(() => import("@/pages/auth/otp"));
const OrganisationResubmitPage = lazy(() => import("@/pages/organisation-resubmit"));
const InvitationPage = lazy(() => import("@/pages/auth/invitation"));

const MyProfilePage = lazy(() => import("@/pages/profile/my"));
const EditProfilePage = lazy(() => import("@/pages/profile/edit"));

const AdminPage = lazy(() => import("@/pages/admin"));
const AdminAuditPage = lazy(() => import("@/pages/admin/audit"));
const AdminConfigurationPage = lazy(() => import("@/pages/admin/configuration/"));
const AdminOrganisationsPage = lazy(() => import("@/pages/admin/organisations"));
const AdminOrganisationDetailsPage = lazy(() => import("@/pages/admin/organisation-details"));
const AdminRolesPage = lazy(() => import("@/pages/admin/roles"));
const AdminUsersPage = lazy(() => import("@/pages/admin/users"));
const AdminAddUsersPage = lazy(() => import("@/pages/admin/add-user"));
const AdminUserDetailsPage = lazy(() => import("@/pages/admin/user-details"));

const AdminCargoConfigurationPage = lazy(() => import("@/pages/admin/configuration/cargo"));
const AdminDocumentsConfigurationPage = lazy(() => import("@/pages/admin/configuration/documents"));
const AdminFinancialConfigurationPage = lazy(() => import("@/pages/admin/configuration/financial"));
const AdminGateConfigurationPage = lazy(() => import("@/pages/admin/configuration/gate"));
const AdminGatelaneConfigurationPage = lazy(() => import("@/pages/admin/configuration/gate-lanes"));
const AdminIntegrationsConfigurationPage = lazy(() => import("@/pages/admin/configuration/integrations"));
const AdminMaintenanceConfigurationPage = lazy(() => import("@/pages/admin/configuration/maintenance"));
const AdminNotificationsConfigurationPage = lazy(() => import("@/pages/admin/configuration/notifications"));
const AdminOrganisationConfigurationPage = lazy(() => import("@/pages/admin/configuration/organisation"));
const AdminSecurityConfigurationPage = lazy(() => import("@/pages/admin/configuration/security"));
const AdminStorageConfigurationPage = lazy(() => import("@/pages/admin/configuration/storage"));
const AdminTerminalConfigurationPage = lazy(() => import("@/pages/admin/configuration/terminal"));
const AdminRetentionConfigurationPage = lazy(() => import("@/pages/admin/configuration/retention"));
const AdminLocationsConfigurationPage = lazy(()=> import("@/pages/admin/configuration/locations"))
const AdminCustomsEquipmentPage = lazy(()=> import("@/pages/admin/configuration/equipment"))
const AdminCustomsTariffsConfigurationPage = lazy(() => import("@/pages/admin/configuration/customs-tariffs"));

const FinancePage = lazy(() => import("@/pages/finance"));
const FinanceDashboardPage = lazy(() => import("@/pages/finance/dashboard"));
const FinanceInvoicesPage = lazy(() => import("@/pages/finance/invoices"));
const FinancePaymentsPage = lazy(() => import("@/pages/finance/payments"));
 
const FinanceCreditPage = lazy(() => import("@/pages/finance/credit/all"));
const PortalCreditPage = lazy(() => import("@/pages/finance/credit/portal"));
const PortalCreditApplyPage = lazy(() => import("@/pages/finance/credit/apply"));
		
const FinanceCreditTiersPage = lazy(() => import("@/pages/finance/credit-tiers"));
const FinanceCreditTierFormPage = lazy(() => import("@/pages/finance/credit-tiers/form"));
const FinanceCollectionsPage = lazy(() => import("@/pages/finance/collections"));
const FinanceStatementPage = lazy(() => import("@/pages/finance/statement"));
const FinanceApprovalsPage = lazy(() => import("@/pages/finance/approvals"));
const FinanceTaxPage = lazy(() => import("@/pages/finance/tax"));
const FinanceReconciliationPage = lazy(() => import("@/pages/finance/reconciliation"));

const GatePage = lazy(() => import("@/pages/gate"));
const GateDashboardPage = lazy(() => import("@/pages/gate/dashboard"));
const GateConsolePage = lazy(() => import("@/pages/gate/console"));

const TransportAppointmentsPage = lazy(() => import("@/pages/portal/transport/appointments"));
const TransportPassesPage = lazy(() => import("@/pages/portal/transport/passes"));
const TransportPassDetailsPage = lazy(() => import("@/pages/portal/transport/pass-details"));
const TransportVehiclesPage = lazy(() => import("@/pages/portal/transport/vehicles"));
const TransportVehicleFormPage = lazy(() => import("@/pages/portal/transport/vehicle-form"));
const TransportDriversPage = lazy(() => import("@/pages/portal/transport/drivers"));
const TransportDriverFormPage = lazy(() => import("@/pages/portal/transport/driver-form"));
const DirectIntakePage = lazy(() => import("@/pages/portal/shipment/direct-intake"));
const OperationsOverridesPage = lazy(()=>import("@/pages/operations/documentation"))
const TransportDriverAssignmentsPage = lazy(() => import("@/pages/portal/transport/driver-assignments"));
const TransportBookAppointmentsPage = lazy(() => import("@/pages/portal/transport/book-appointments"));
const TransportVehicleDetailsPage = lazy(() => import("@/pages/portal/transport/vehicle-details"));

const OperationsDashboardPage = lazy(() => import("@/pages/operations/dashboard"));
const OperationsHoldsPage = lazy(() => import("@/pages/operations/holds"));
const OperationsReceivingPage = lazy(() => import("@/pages/operations/receiving/"));
const OperationsReceivingNewPage = lazy(() => import("@/pages/operations/receiving/new"));
const OperationsReceivingDetailsPage = lazy(() => import("@/pages/operations/receiving/details"));

const ExaminationsPage = lazy(() => import("@/pages/operations/examination/"));
const ScheduleExaminationPage = lazy(() => import("@/pages/operations/examination/schedule"));
const ExaminationReviewPage = lazy(() => import("@/pages/operations/examination/review"));
const ExaminationDetailsPage = lazy(() => import("@/pages/operations/examination/details"));
const StartExaminationPage = lazy(() => import("@/pages/operations/examination/start"));
const ExaminationReviewDetailsPage = lazy(() => import("@/pages/operations/examination/review-details"));

const OperationsWarehousePage = lazy(() => import("@/pages/operations/warehouse"));
const OperationsYardPage = lazy(() => import("@/pages/operations/yard"));
const OperationsManifestPage = lazy(() => import("@/pages/manifest"));

const OperationsInventoryPage = lazy(() => import("@/pages/operations/inventory/"));
const OperationsInventoryDetailsPage = lazy(() => import("@/pages/operations/inventory/details"));

const GateAppointmentsPage = lazy(() => import("@/pages/gate/appointments"));
const GateAppointmentDetailsPage = lazy(() => import("@/pages/gate/appointments-details"));

const OperationsManifestReviewPage = lazy(() => import("@/pages/manifest/review"));
const OperationsManifestIntakePage = lazy(() => import("@/pages/manifest/intake"));
const OperationsManifestDetailsPage = lazy(() => import("@/pages/manifest/details"));

const OperationsValueAddedPage = lazy(() => import("@/pages/operations/value-added/"));
const OperationsValueAddedNewPage = lazy(() => import("@/pages/operations/value-added/new"));
const OperationsValueAddedDetailsPage = lazy(() => import("@/pages/operations/value-added/details"));

const OperationsReviewPage = lazy(() => import("@/pages/shipment/review"));
const OperationsShipmentReviewPage = lazy(() => import("@/pages/shipment/shipment-review-details"));
const OperationDocumentationPage = lazy(()=>import("@/pages/operations/documentation/"))
const OperationDocumentDetailsPage = lazy(()=>import("@/pages/operations/documentation/details"))
const OperationsOverstayPage = lazy(()=>import("@/pages/operations/overstay"))
const PortalDashboardPage = lazy(() => import("@/pages/portal/dashboard"));
const CargoPage = lazy(() => import("@/pages/portal/cargo"));
const CargoDetailPage = lazy(() => import("@/pages/portal/cargo/$id"));
const ContainerDetailPage = lazy(() => import("@/pages/portal/cargo/container"));
const PackageDetailPage = lazy(() => import("@/pages/portal/cargo/package"));
const ServiceRequestPage = lazy(() => import("@/pages/portal/cargo/service-request"));
const DiscrepancyClaimPage = lazy(() => import("@/pages/portal/cargo/claim"));
const PortalDocumentsPage = lazy(() => import("@/pages/portal/documents/"));
const PortalDocumentDetailsPage = lazy(() => import("@/pages/portal/documents/details"));
const PortalInvoicesPage = lazy(() => import("@/pages/portal/invoices"));
const PortalPaymentsPage = lazy(() => import("@/pages/portal/payments"));
const InvoiceDisputePage = lazy(() => import("@/pages/portal/payments/dispute"));
const StatementPage = lazy(() => import("@/pages/portal/statement"));
const KycPage = lazy(() => import("@/pages/portal/kyc"));
const PortalShipmentsPage = lazy(() => import("@/pages/portal/shipment"));
const NewPortalShipmentPage = lazy(() => import("@/pages/portal/shipment/new"));
const PortalShipmentDetailsPage = lazy(() => import("@/pages/portal/shipment/details"));
const DelegationPage = lazy(() => import("@/pages/portal/delegation"));
const PortalUsersPage = lazy(() => import("@/pages/portal/users"));

const PortalQuotesPage = lazy(() => import("@/pages/portal/quotes"));
const PortalNewQuotePage = lazy(() => import("@/pages/portal/quotes/new"));
const PortalQuoteDetailsPage = lazy(() => import("@/pages/portal/quotes/details"));

const OperationsQuotesPage = lazy(() => import("@/pages/operations/quotes"));
const OperationsQuoteDetailsPage = lazy(() => import("@/pages/operations/quotes/details"));

const ReportsPage = lazy(() => import("@/pages/reports/"));
const ReportsOperationsPage = lazy(() => import("@/pages/reports/operations"));
const ReportsFinancialPage = lazy(() => import("@/pages/reports/financial"));
const ReportsCompliancePage = lazy(() => import("@/pages/reports/compliance"));

const Unauthorized = lazy(() => import("@/pages/errors/401"));
const NotFoundPage = lazy(() => import("@/pages/errors/404"));
const ForbiddenPage = lazy(() => import("@/pages/errors/403"));
const RateLimitedPage = lazy(() => import("@/pages/errors/429"));
const ServerErrorPage = lazy(() => import("@/pages/errors/500"));
const AccountSuspended = lazy(() => import("@/pages/errors/suspended"));
const MaintenancePage = lazy(() => import("@/pages/errors/maintenance"));

export default function Routers() {
	return (
		<Suspense fallback={<Preloader />}>
			<Routes>
				<Route element={<RootLayout />}>
					<Route path="/" element={<HomePage />} />
					<Route path="/index" element={<Navigate to="/" replace />} />
					<Route path="/about" element={<AboutPage />} />
					<Route path="/contact" element={<ContactPage />} />
					<Route path="/faq" element={<FaqPage />} />
					<Route path="/news" element={<NewsPage />} />
					<Route path="/quote" element={<QuotePage />} />
					<Route path="/calculate-duty" element={<CalculateDutyPage />} />
					<Route path="/services" element={<ServicesPage />} />
					<Route path="/tracking" element={<TrackingPage />} />
					<Route path="/verify" element={<VerifyPage />} />
					<Route path="/terms" element={<TermsPage />} />
					<Route path="/privacy" element={<PrivacyPage />} />
					<Route path="/careers" element={<CareersPage />} />
					<Route path="/compliance" element={<CompliancePage />} />
					<Route path="/for/:audience" element={<AudiencePage />} />
					<Route path="/how-it-works" element={<HowItWorksPage />} />

					<Route path="/login" element={<LoginPage />} />
					<Route path="/register" element={<RegisterPage />} />
					<Route path="/register/:token" element={<RegisterPage />} />
					<Route path="/invitation/:token" element={<InvitationPage />} />
					<Route path="/forgot-password" element={<ForgotPasswordPage />} />
					<Route path="/reset-password" element={<ResetPasswordPage />} />
					<Route path="/logout" element={<LogoutPage />} />
					<Route path="/session-management" element={<SessionManagementPage />} />
					<Route path="/change-password" element={<ChangePasswordPage />} />

					<Route path="/otp" element={<OtpPage />} />
					<Route path="/mfa" element={<MfaChallengePage />} />

					<Route element={<RequireAuth />}>
						<Route path="/mfa/setup" element={<MfaSetupPage />} />
						<Route path="/my-profile" element={<MyProfilePage />} />
						<Route path="/profile/edit" element={<EditProfilePage />} />

						<Route path="/admin" element={<AdminPage />} />
						<Route path="/admin/audit" element={<AdminAuditPage />} />
						<Route path="/admin/configuration" element={<AdminConfigurationPage />} />
						<Route path="/admin/organisations" element={<AdminOrganisationsPage />} />
						<Route path="/admin/organisations/:id" element={<AdminOrganisationDetailsPage />} />
						<Route path="/admin/roles" element={<AdminRolesPage />} />
						<Route path="/admin/users" element={<AdminUsersPage />} />
						<Route path="/admin/user/add" element={<AdminAddUsersPage />} />
						<Route path="/admin/users/:id" element={<AdminUserDetailsPage />} />

						<Route path="/admin/configuration/organisation" element={<AdminOrganisationConfigurationPage />} />
						<Route path="/admin/configuration/terminal" element={<AdminTerminalConfigurationPage />} />
						<Route path="/admin/configuration/cargo" element={<AdminCargoConfigurationPage />} />
						<Route path="/admin/configuration/documents" element={<AdminDocumentsConfigurationPage />} />
						<Route path="/admin/configuration/gate" element={<AdminGateConfigurationPage />} />
						<Route path="/admin/configuration/gate-lanes" element={<AdminGatelaneConfigurationPage />} />
						<Route path="/admin/configuration/locations" element={<AdminLocationsConfigurationPage />} />
						<Route path="/admin/configuration/integrations" element={<AdminIntegrationsConfigurationPage />} />
						<Route path="/admin/configuration/maintenance" element={<AdminMaintenanceConfigurationPage />} />
						<Route path="/admin/configuration/notifications" element={<AdminNotificationsConfigurationPage />} />
						<Route path="/admin/configuration/security" element={<AdminSecurityConfigurationPage />} />
						<Route path="/admin/configuration/storage" element={<AdminStorageConfigurationPage />} />
						<Route path="/admin/configuration/terminal" element={<AdminTerminalConfigurationPage />} />
						<Route path="/admin/configuration/financial" element={<AdminFinancialConfigurationPage />} />
						<Route path="/admin/configuration/financial" element={<AdminFinancialConfigurationPage />} />
						<Route path="/admin/configuration/financial" element={<AdminFinancialConfigurationPage />} />
						<Route path="/admin/configuration/retention" element={<AdminRetentionConfigurationPage />} />
						<Route path="/admin/configuration/customs-tariffs" element={<AdminCustomsTariffsConfigurationPage />} />
						<Route path="/admin/configuration/equipment" element={<AdminCustomsEquipmentPage />} />
						 
						<Route path="/finance" element={<FinancePage />} />
						<Route path="/finance/dashboard" element={<FinanceDashboardPage />} />
						<Route path="/finance/invoices" element={<FinanceInvoicesPage />} />
						<Route path="/finance/payments" element={<FinancePaymentsPage />} />
					
						<Route path="/finance/credit" element={<FinanceCreditPage />} />
						<Route path="/finance/credit-tiers" element={<FinanceCreditTiersPage />} />
						<Route path="/finance/credit-tiers/new" element={<FinanceCreditTierFormPage />} />
						<Route path="/finance/credit-tiers/:id" element={<FinanceCreditTierFormPage />} />
						
						<Route path="/portal/credit" element={<PortalCreditPage />} />
						<Route path="/portal/credit/apply" element={<PortalCreditApplyPage />} />

						<Route path="/finance/collections" element={<FinanceCollectionsPage />} />
						<Route path="/finance/statement/" element={<FinanceStatementPage />} />
						<Route path="/finance/approvals" element={<FinanceApprovalsPage />} />
						<Route path="/finance/tax" element={<FinanceTaxPage />} />
						<Route path="/finance/reconciliation" element={<FinanceReconciliationPage />} />

						<Route path="/gate" element={<GatePage />} />
						<Route path="/gate/dashboard" element={<GateDashboardPage />} />
						<Route path="/gate/in" element={<GateConsolePage />} />
						<Route path="/gate/out" element={<GateConsolePage />} />
						
						<Route path="/operations" element={<OperationsDashboardPage />} />
						<Route path="/operations/dashboard" element={<OperationsDashboardPage />} />

						<Route path="/operations/holds" element={<OperationsHoldsPage />} />
						<Route path="/operations/receiving" element={<OperationsReceivingPage />} />
						<Route path="/operations/receiving/new" element={<OperationsReceivingNewPage />} />		
						<Route path="/operations/receiving/details/:id" element={<OperationsReceivingDetailsPage />} />		
								
						<Route path="/operations/examinations" element={<ExaminationsPage />} />
						<Route path="/operations/examinations/schedule" element={<ScheduleExaminationPage />} />
						<Route path="/operations/examinations/start/:id" element={<StartExaminationPage />} />
						<Route path="/operations/examinations/review" element={<ExaminationReviewPage />} />
						<Route path="/operations/examinations/:id" element={<ExaminationDetailsPage />} />
						<Route path="/operations/examinations/review/:id" element={<ExaminationReviewDetailsPage />} />

						<Route path="/operations/documentation" element={<OperationDocumentationPage />} />
						<Route path="/operations/documentation/:id" element={<OperationDocumentDetailsPage />} />

						<Route path="/operations/warehouse" element={<OperationsWarehousePage />} />
						<Route path="/operations/yard" element={<OperationsYardPage />} />
						<Route path="/operations/manifest" element={<OperationsManifestPage />} />
						
						<Route path="/operations/inventory" element={<OperationsInventoryPage />} />
						<Route path="/operations/inventory/:id" element={<OperationsInventoryDetailsPage />} />
						
						<Route path="/gate/appointments" element={<GateAppointmentsPage />} />
						<Route path="/gate/appointment/:id" element={<GateAppointmentDetailsPage />} />

						<Route path="/operations/manifests/review" element={<OperationsManifestReviewPage />} />
						<Route path="/operations/manifests/intake" element={<OperationsManifestIntakePage />} />
						<Route path="/operations/manifest/details/:id" element={<OperationsManifestDetailsPage />} />

						<Route path="/operations/value-added" element={<OperationsValueAddedPage />} />
						<Route path="/operations/value-added/new" element={<OperationsValueAddedNewPage />} />		
						<Route path="/operations/value-added/:id" element={<OperationsValueAddedDetailsPage />} />					

						<Route path="/operations/overrides" element={<OperationsOverridesPage />} />
						<Route path="/operations/overstay" element={<OperationsOverstayPage />}/>
						<Route path="/operations/shipments/review" element={<OperationsReviewPage />} />
						<Route path="/operations/shipments/:id" element={<OperationsShipmentReviewPage />} />
						
						<Route path="/operations/quotes" element={<OperationsQuotesPage />} />	
						<Route path="/operations/quotes/:id" element={<OperationsQuoteDetailsPage />} />

						<Route path="/portal/quotes" element={<PortalQuotesPage />} />
						<Route path="/portal/quotes/new" element={<PortalNewQuotePage />} />		
						<Route path="/portal/quotes/:id" element={<PortalQuoteDetailsPage />} />
						
						<Route path="/portal" element={<PortalDashboardPage />} />
						<Route path="/portal/dashboard" element={<PortalDashboardPage />} />
						<Route path="/portal/cargo" element={<CargoPage />} />
						<Route path="/portal/shipments" element={<PortalShipmentsPage />} />
						<Route path="/portal/shipment/new" element={<NewPortalShipmentPage />} />
						<Route path="/portal/direct-intake" element={<DirectIntakePage />} />
						<Route path="/portal/shipment/edit/:id" element={<NewPortalShipmentPage />} />
						<Route path="/portal/shipments/:id" element={<PortalShipmentDetailsPage />} />
						
						<Route path="/portal/appointments" element={<TransportAppointmentsPage />} />
						<Route path="/portal/vehicles" element={<TransportVehiclesPage />} />
						<Route path="/portal/vehicle/add" element={<TransportVehicleFormPage />} />
						<Route path="/portal/vehicle/edit/:id" element={<TransportVehicleFormPage />} />
						<Route path="/portal/drivers" element={<TransportDriversPage />} />
						<Route path="/portal/driver/add" element={<TransportDriverFormPage />} />
						<Route path="/portal/driver/edit/:id" element={<TransportDriverFormPage />} />
						<Route path="/portal/drivers/assignments" element={<TransportDriverAssignmentsPage />} />
						<Route path="/portal/appointments/book" element={<TransportBookAppointmentsPage />} />
						<Route path="/portal/vehicle/details/:id" element={<TransportVehicleDetailsPage />} />
						<Route path="/portal/passes" element={<TransportPassesPage />} />
						<Route path="/portal/passes/:id" element={<TransportPassDetailsPage />} />
						
						<Route path="/portal/cargo/:id" element={<CargoDetailPage />} />
						<Route path="/portal/containers/:id" element={<ContainerDetailPage />} />
						<Route path="/portal/packages/:id" element={<PackageDetailPage />} />
						<Route path="/portal/cargo/:id/service-request" element={<ServiceRequestPage />} />
						<Route path="/portal/cargo/:id/claim" element={<DiscrepancyClaimPage />} />
						
						<Route path="/portal/documents" element={<PortalDocumentsPage />} />
						<Route path="/portal/documents/:id" element={<PortalDocumentDetailsPage />} />
						<Route path="/portal/invoices" element={<PortalInvoicesPage />} />
						<Route path="/portal/payments" element={<PortalPaymentsPage />} />
						<Route path="/portal/payments/dispute" element={<InvoiceDisputePage />} />
						<Route path="/portal/statement" element={<StatementPage />} />
						<Route path="/portal/kyc" element={<KycPage />} />
						<Route path="/portal/delegation" element={<DelegationPage />} />
						<Route path="/portal/users" element={<PortalUsersPage />} />

						<Route path="/reports" element={<ReportsPage />} />
						<Route path="/reports/operations" element={<ReportsOperationsPage />} />
						<Route path="/reports/financial" element={<ReportsFinancialPage />} />
						<Route path="/reports/compliance" element={<ReportsCompliancePage />} />
						
						<Route path="/organisation-resubmit" element={<OrganisationResubmitPage />} />
						<Route path="/organisation/review" element={<OrganisationResubmitPage />} />
						
					</Route>

					<Route path="/401" element={<Unauthorized />} />
					<Route path="/404" element={<NotFoundPage />} />
					<Route path="/403" element={<ForbiddenPage />} />
					<Route path="/429" element={<RateLimitedPage />} />
					<Route path="/500" element={<ServerErrorPage />} />
					<Route path="/unauthorized" element={<Unauthorized />} />
					<Route path="/maintenance" element={<MaintenancePage />} />
					<Route path="/account-suspended" element={<AccountSuspended />} />
					<Route path="*" element={<NotFoundPage />} />
				</Route>
			</Routes>
		</Suspense>
	);
}