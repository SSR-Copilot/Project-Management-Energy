/**
 * The app frame: the shell wrapping the routes.
 *
 * Two things are decided here rather than per screen:
 *
 *  - **the rail.** The project overview has no left rail; the five cost screens do. That is
 *    the canvas layout (the overview's own header has no `cmp_Left_Navigation` child) and
 *    also the sensible one — the widest grid in the app should not give up 200 px, and cost
 *    sections mean nothing before a project is chosen.
 *  - **the page title.** The cost screens put the project name in the header band; the
 *    overview does not, because no project is selected yet.
 */
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { languageLabel } from "@/data/currentUser";
import { useCurrentUser } from "@/app/useCurrentUser";
import { AppShell, LoadingOverlay, EmptyState, pmHeaderTitle, projectPermissionLabel } from "@/components";
import { useSession } from "@/app/SessionContext";
import { appTabUrl, resolvePlayAppUrl } from "@/app/deepLinks";
import { AppRoutes } from "@/app/routes";
import { adminEntriesVisible } from "@/app/adminAccess";
import { adminPageTitle } from "@/app/adminTitles";
import { useHasTracedError } from "@/app/useHasTracedError";
import { useRailIntentPrefetch } from "@/app/useRailIntent";
import { ReportProblemPanel } from "@/features/shared/report-problem/ReportProblemPanel";

/*
 * D162 (FE-SH-02): one element for the whole session. A new `<AppRoutes/>` per `App` render re-rendered the active screen for
 * shell-only changes (the report panel opening or closing, the current user arriving). With the same element React skips it;
 * navigation and the session still reach the routes through their contexts, exactly as before.
 */
const ROUTES = <AppRoutes />;

export default function App() {
  const { session, project, projectId, envVars, loading, error } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [reportOpen, setReportOpen] = useState(false);
  /*
   * The badge's own two Dataverse rows, loaded once per session. Separate from `useSession` on
   * purpose: neither is needed to render a screen, so a slow or forbidden read of the Graph
   * virtual table behind `companyName` must not hold up the app's first paint.
   */
  const currentUser = useCurrentUser();
  /* D162 (FE-SH-08): subscribed, so the header's warning icon appears when the error is traced, not at the next unrelated render. */
  const tracedError = useHasTracedError();
  /* T-C03: hovering or focusing a rail entry starts that screen's chunk (and, behind its own switch, its first reads). */
  useRailIntentPrefetch(projectId, pathname);

  const onCostScreen = pathname.startsWith("/costs/");
  /** The PM header's Permissions row; `undefined` (row omitted) while the server decides (D1, HP-1). */
  const permissionLabel = projectPermissionLabel(projectId);
  /*
   * `cmp_Header.OnLogoClick` on the Cost screens = `Launch(gblPMAppURL)` (`Capex Costs Screen.pa.yaml:2333-2335`): the logo
   * opens the Project Management app in a new tab, with no project. This app IS that app, so it is the project list
   * (`/projects`), built with the same environment-aware URL as every other new-tab link (CONVENTIONS rule 12, D90).
   */
  const openPmApp = () => {
    try {
      const appUrl = resolvePlayAppUrl({
        sessionAppUrl: session?.appUrl,
        environmentId: session?.environmentId,
        appOrigin: window.location.origin,
      });
      window.open(
        appTabUrl({ currentUrl: window.location.href, ...(appUrl === undefined ? {} : { appUrl }), path: "/projects" }),
        "_blank", "noopener,noreferrer",
      );
    } catch {
      /* the link could not be built; the logo does nothing, as before */
    }
  };
  /*
   * No canvas control; code-app shell spinner. On the Cost routes the shell renders while the
   * session loads (D58) and `CostProjectGate` (`app/routes.tsx`) shows its own inline "Loading
   * project…" spinner (`cost-project-loading`, D60), so the rail and header stay visible, no Cost
   * screen mounts or starts a query before the project exists, and the body is never blank. Every
   * other route (the project list, PM, Admin, `/`) keeps the blocking overlay unchanged.
   */
  if (loading && !onCostScreen) return <LoadingOverlay mode="blocking" label="Please wait..." />;

  /*
   * The header name is the DATAVERSE one, falling back to the host's. `User().FullName` — what
   * the canvas pill shows — is the systemuser row ("Shakti Singh Rajput"), while
   * `getContext().user.fullName` is the Entra display name, which at VSB reads
   * "Singh Rajput, Shakti (external)". Same person, and the header was showing the wrong string.
   */
  const userName = currentUser.data?.fullName ?? session?.fullName;
  const userEmail = currentUser.data?.mail ?? session?.userPrincipalName;
  const userLanguage = languageLabel(navigator.language);

  /*
   * The Project Management and administration screens carry the rail too (`LeftNav` picks the
   * item set from the path). PM screens show the selected project in the header like the cost
   * screens; the admin screens are not project-scoped.
   */
  const onProjectScreen = pathname.startsWith("/project/");
  const showRail = onCostScreen || onProjectScreen || pathname.startsWith("/admin/");
  const showsProject = onCostScreen || onProjectScreen;
  const onAdminScreen = pathname.startsWith("/admin/");
  /*
   * Shell parity (20 Oct 2026): the PM and admin screens' `cmp_Header` shows a back arrow
   * (`Image3`, `OnLogoClick` → `Navigate('Project Main Screen')`), and on PM screens the name
   * reads "New Project" with no project selected and carries the Cluster State line under it.
   * Through the router, so the unsaved-changes guard (`useBlocker`) still gets its say.
   */
  const pageTitle = onProjectScreen ? pmHeaderTitle(projectId, project?.projectName)
    : showsProject ? project?.projectName || undefined : adminPageTitle(pathname);
  /* The two admin role flags, with the local-run bypass (`app/adminAccess.ts`). */
  const adminVisible = adminEntriesVisible(currentUser.data);

  return (
    <AppShell
      showRail={showRail}
      contentScrolls={onProjectScreen || onAdminScreen}
      {...(pageTitle ? { pageTitle } : {})}
      {...(onProjectScreen && project?.clusterStateName ? { projectStatus: project.clusterStateName } : {})}
      {...(onProjectScreen || onAdminScreen ? { onBack: () => navigate("/projects") } : {})}
      {...(onCostScreen ? { onLogoClick: openPmApp } : {})}
      {...(showsProject && project?.approvalState
        ? { approvalState: project.approvalState }
        : {})}
      {...(userName ? { userName } : {})}
      {...(userEmail ? { userEmail } : {})}
      {...(currentUser.data?.photo ? { userPhoto: currentUser.data.photo } : {})}
      {...(userLanguage ? { userLanguage } : {})}
      {...(currentUser.data?.companyName
        ? { userBusinessUnit: currentUser.data.companyName }
        : {})}
      /*
       * The badge's AddHome row is `$"{Concat(gblCurrentUser.EditableCounties, $"{name}; ")}"`
       * — one entry per qualifying role, trailing separator and all, which is why the canvas
       * reference reads "France; France; Germany;".
       */
      {...(currentUser.data?.editableCountries.length
        ? { userCountries: `${currentUser.data.editableCountries.join("; ")};` }
        : {})}
      /*
       * Its World row is a fixed label, shown on `IsProjectDataAllCountries` — in the Cost app's
       * `cmp_Header` only. The PM `cmp_Header` has no World row (it has Permissions in its place),
       * so the project list, PM and Application Settings screens leave it out (5 Nov 2026).
       */
      {...(onCostScreen && currentUser.data?.isProjectDataAllCountries
        ? { userDataScope: "Project Data All Countries" }
        : {})}
      /*
       * The PM `cmp_Header`'s Permissions row ("Can edit Project" / "Can view Project"), on every
       * screen that header serves — the project list, the PM screens and Application Settings. The
       * Cost app's `cmp_Header` has no such row. D1: the answer comes from the privilege seam, and
       * while the server decides (`serverEnforcedProvider`) there is no answer, so the row is
       * omitted (DIVERGENCE, `headerRules.projectPermissionLabel`).
       */
      {...(onCostScreen || permissionLabel === undefined ? {} : { userPermission: permissionLabel })}
      {...(envVars.vsb_AppVersion ? { appVersion: envVars.vsb_AppVersion } : {})}
      {...(envVars.vsb_EnvironmentName ? { environmentName: envVars.vsb_EnvironmentName } : {})}
      {...(envVars.vsb_VSBCloudInfoCenterUrl
        ? { infoCenterUrl: envVars.vsb_VSBCloudInfoCenterUrl }
        : {})}
      hasError={Boolean(error) || tracedError}
      onReportProblem={() => setReportOpen(true)}
      /*
       * `cmp_Header` user menu, `appSettingsKey` → `Navigate('Admin Project Default Checklists Screen')`,
       * `ItemVisible: Or(IsApplicationAdministrator, IsControllerOwnData)` — see `app/adminAccess.ts`.
       * PM `cmp_Header` only: the Cost app's `cmp_Header` has no `appSettingsKey` row, so the Cost
       * screens leave it out (5 Nov 2026).
       */
      {...(adminVisible && !onCostScreen ? { onAppSettings: () => navigate("/admin/default-checklists") } : {})}
      adminVisible={adminVisible}
    >
      {error ? (
        <EmptyState
          title="The app could not finish starting"
          description={
            import.meta.env.DEV
              ? `DEV: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`
              : "Please try opening the app again. If the problem continues, use Help to report it."
          }
          {...(onCostScreen ? { action: { label: "Back to Projects", onClick: () => navigate("/projects") } } : {})}
        />
      ) : (
        ROUTES
      )}
      <ReportProblemPanel open={reportOpen} onDismiss={() => setReportOpen(false)} />
    </AppShell>
  );
}
