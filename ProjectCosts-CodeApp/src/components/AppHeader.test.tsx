// @vitest-environment jsdom
/**
 * The user menu's "Application Settings" row — `cmp_Header` `appSettingsKey`, which in the canvas
 * navigates to `Admin Project Default Checklists Screen`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FluentProvider } from "@fluentui/react-components";
import { vsbTheme } from "@/theme/fluent";
import { AppHeader } from "./AppHeader";
import {
  brandInfoColorCanvasParity, brandVersionVisible, environmentHeaderFill, environmentInfoColorCanvasParity, environmentVersionVisible,
  pmHeaderTitle, projectPermissionLabel, projectStatusColour, projectStatusIcon, projectStatusLabel,
  projectStatusVisible, PROJECT_PERMISSION_LABEL,
} from "./headerRules";
import { ALLOW_ALL, DENY_ALL, serverEnforcedProvider, type PrivilegeProvider } from "@/platform/privileges";
import { palette } from "@/theme/tokens";

const renderHeader = (onAppSettings?: () => void) =>
  render(
    <FluentProvider theme={vsbTheme}>
      <AppHeader hasError={false} onReportProblem={() => undefined} {...(onAppSettings ? { onAppSettings } : {})} />
    </FluentProvider>,
  );

describe("AppHeader user menu", () => {
  it("UT-HEADER-001 Application Settings is the first row and runs its handler", async () => {
    const user = userEvent.setup();
    const onAppSettings = vi.fn();
    renderHeader(onAppSettings);
    await user.click(screen.getByTestId("header-user"));
    const items = await screen.findAllByRole("menuitem");
    expect(items[0]).toHaveAttribute("data-testid", "header-user-app-settings");
    expect(items[0]).toHaveTextContent("Application Settings");
    await user.click(items[0]!);
    expect(onAppSettings).toHaveBeenCalledTimes(1);
  });

  it("UT-HEADER-002 the row is omitted when no handler is supplied", async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.click(screen.getByTestId("header-user"));
    await screen.findAllByRole("menuitem");
    expect(screen.queryByTestId("header-user-app-settings")).not.toBeInTheDocument();
  });

  it("UT-HEADER-014 the Permissions row sits between Countries and Version with the supplied text, and is omitted without one", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} userCountries="Germany;"
          userPermission={PROJECT_PERMISSION_LABEL.canEdit} />
      </FluentProvider>,
    );
    await user.click(screen.getByTestId("header-user"));
    const items = await screen.findAllByRole("menuitem");
    // The PM canvas order; Home renders as an empty row when there is no company name.
    expect(items.map((i) => i.getAttribute("data-testid"))).toEqual([
      "header-user-business-unit", "header-user-countries", "header-user-permissions", "header-user-version",
    ]);
    expect(screen.getByTestId("header-user-business-unit").textContent).toBe("");
    expect(screen.getByTestId("header-user-permissions")).toHaveTextContent("Can edit Project");
    expect(screen.getByTestId("header-user-permissions")).toHaveAttribute("aria-label", "Permissions");
    unmount();
    renderHeader();
    await user.click(screen.getByTestId("header-user"));
    const bare = await screen.findAllByRole("menuitem");
    expect(screen.queryByTestId("header-user-permissions")).not.toBeInTheDocument();
    // Home and AddHome have no `ItemVisible`: they stay, empty, with nothing to show.
    expect(bare.map((i) => i.getAttribute("data-testid"))).toEqual([
      "header-user-business-unit", "header-user-countries", "header-user-version",
    ]);
    expect(screen.getByTestId("header-user-countries").textContent).toBe("");
  });

  it("UT-HEADER-017 (D157) the InfoCenter item opens an http(s) address and refuses any other scheme", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      const openInfoCenter = async (url: string) => {
        const { unmount } = render(
          <FluentProvider theme={vsbTheme}>
            <AppHeader hasError={false} onReportProblem={() => undefined} infoCenterUrl={url} />
          </FluentProvider>,
        );
        await user.click(screen.getByTestId("header-help"));
        await user.click(await screen.findByTestId("header-help-infocenter"));
        unmount();
      };
      await openInfoCenter("javascript:alert(1)");
      await openInfoCenter("not a url");
      expect(open).not.toHaveBeenCalled();
      await openInfoCenter("https://vsb.example/infocenter");
      expect(open).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenCalledWith("https://vsb.example/infocenter", "_blank", "noopener");
    } finally {
      open.mockRestore();
    }
  });

  it("UT-HEADER-015 every menu row draws its canvas MDL2 glyph as an inline SVG on the 2048 em, not a Fluent lookalike", async () => {
    const user = userEvent.setup();
    render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} onAppSettings={() => undefined}
          userEmail="a@b.c" userLanguage="en-US, [en]" userBusinessUnit="VSB" userCountries="Germany;"
          userPermission={PROJECT_PERMISSION_LABEL.canView} userDataScope="Project Data All Countries" />
      </FluentProvider>,
    );
    await user.click(screen.getByTestId("header-user"));
    const items = await screen.findAllByRole("menuitem");
    expect(items).toHaveLength(8);
    for (const item of items) {
      const svg = item.querySelector("svg");
      expect(svg?.getAttribute("viewBox"), item.getAttribute("data-testid") ?? "").toBe("-256 -256 2560 2560");
      expect(svg?.querySelector("path")?.getAttribute("d")?.length ?? 0).toBeGreaterThan(40);
    }
  });

  it("UT-HEADER-016 projectPermissionLabel is the canvas If(CanEditSelectedProject, …) through the D1 privilege seam, for a provider that answers", () => {
    const answers: PrivilegeProvider = { forTable: () => ALLOW_ALL, forRecord: () => ALLOW_ALL, answersPerRecord: true };
    // No project selected: the flag starts `false` in App.OnStart.
    expect(projectPermissionLabel(undefined, answers)).toBe("Can view Project");
    // A provider that allows everything and says it answers: a selected project reads editable.
    expect(projectPermissionLabel("p-1", answers)).toBe("Can edit Project");
    // A provider denying RecordInfo(EditPermission) flips the text …
    const noEdit: PrivilegeProvider = { forTable: () => ALLOW_ALL, forRecord: () => DENY_ALL };
    expect(projectPermissionLabel("p-1", noEdit)).toBe("Can view Project");
    // … as does one denying DataSourceInfo(CreatePermission).
    const noCreate: PrivilegeProvider = { forTable: () => DENY_ALL, forRecord: () => ALLOW_ALL };
    expect(projectPermissionLabel("p-1", noCreate)).toBe("Can view Project");
  });

  it("UT-HEADER-018 DIVERGENCE (D1, HP-1): while the server decides the Permissions row makes no claim, so it is omitted", () => {
    // The shipped provider cannot know the caller's rights: no "Can edit Project" for every project.
    expect(serverEnforcedProvider.answersPerRecord).toBe(false);
    expect(projectPermissionLabel("p-1")).toBeUndefined();
    expect(projectPermissionLabel(undefined)).toBeUndefined();
    // The canvas text returns, unchanged, the day a provider answers per record (D1 option b or c).
    expect(projectPermissionLabel("p-1", { ...serverEnforcedProvider, answersPerRecord: true })).toBe("Can edit Project");
  });
});

describe("AppHeader environment info icon (removed, D148)", () => {
  it("UT-HEADER-003 the canvas twins keep both (i) colour switches, in the canvas colours (akzent5 / akzent3 / #EE940C)", () => {
    // PM `ico_cmp_Header_Info_4` — gblAppColors, with a Hotfix case.
    expect(environmentInfoColorCanvasParity("Dev")).toBe(palette.akzent5);
    expect(environmentInfoColorCanvasParity("Hotfix")).toBe(palette.akzent5);
    expect(environmentInfoColorCanvasParity("Nightly")).toBe(palette.Warning);
    expect(environmentInfoColorCanvasParity("QA")).toBe(palette.akzent3);
    // `gblAppColors.Transparent` — no icon at all.
    expect(environmentInfoColorCanvasParity("Prod")).toBeUndefined();
    expect(environmentInfoColorCanvasParity(undefined)).toBeUndefined();
    // Cost `ico_cmp_Header_Info` — gblAppStyles, and no Hotfix case (`Color.Transparent`).
    expect(brandInfoColorCanvasParity("Dev")).toBe(palette.akzent5);
    expect(brandInfoColorCanvasParity("Nightly")).toBe(palette.Warning);
    expect(brandInfoColorCanvasParity("QA")).toBe(palette.akzent3);
    expect(brandInfoColorCanvasParity("Hotfix")).toBeUndefined();
    expect(brandInfoColorCanvasParity("Prod")).toBeUndefined();
    expect(brandInfoColorCanvasParity(undefined)).toBeUndefined();
    // Not the code app's own Error / Success tokens.
    expect(palette.akzent5).toBe("#d20532");
    expect(palette.akzent3).toBe("#82a51e");
    expect(palette.Warning).toBe("#EE940C");
  });

  /*
   * DIVERGENCE (D148, bug 15341): the canvas draws the (i) under "Cloud" on Cost screens and before Help on PM and
   * admin screens. It has no OnSelect and no Tooltip, so the code app draws it on no header. Replaces the
   * placement tests of 19 Nov 2026 (33ca317), which pinned where the canvas draws it.
   */
  const headers = {
    "Cost screen": { onLogoClick: () => undefined },
    "PM project / admin screen": { onBack: () => undefined },
    "project list": {},
  } as const;

  it("UT-HEADER-004 no (i) icon on any header, in any environment", () => {
    for (const [kind, handlers] of Object.entries(headers)) {
      for (const environmentName of ["Dev", "QA", "Nightly", "Hotfix", "Budgeting", "Prod", undefined]) {
        const label = `${kind} / ${environmentName ?? "no environment"}`;
        const view = render(
          <FluentProvider theme={vsbTheme}>
            <AppHeader hasError={false} onReportProblem={() => undefined} {...handlers}
              environmentName={environmentName} appVersion="1.0.0.1" />
          </FluentProvider>,
        );
        expect(screen.queryByTestId("ico_cmp_Header_Info"), label).toBeNull();
        expect(screen.queryByTestId("ico_cmp_Header_Info_4"), label).toBeNull();
        // No icon of any kind under "Cloud" or in the environment block before Help.
        expect(screen.getByText("Cloud").parentElement!.querySelector("svg"), label).toBeNull();
        expect(screen.getByTestId("con_cmp_Header_Logo_Title_4").querySelector("svg"), label).toBeNull();
        view.unmount();
      }
    }
  });

  it("UT-HEADER-004d the version and the environment name still show where the icon was", () => {
    // Cost, Dev: the version under "Cloud" keeps its " (Dev)" suffix.
    const dev = render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} onLogoClick={() => undefined}
          environmentName="Dev" appVersion="1.0.0.1" />
      </FluentProvider>,
    );
    expect(screen.getByText("Version 1.0.0.1 (Dev)")).toBeInTheDocument();
    dev.unmount();
    // PM, QA: "Quality Assurance" and the version before Help.
    render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} onBack={() => undefined}
          environmentName="QA" appVersion="1.21.780" />
      </FluentProvider>,
    );
    expect(screen.getByTestId("con_cmp_Header_Title_4")).toHaveTextContent("Quality Assurance");
    expect(screen.getByTestId("con_cmp_Header_Version_4")).toHaveTextContent("Version 1.21.780");
  });

  it("UT-HEADER-004a the band takes the canvas colour per environment (con_cmp_Header.Fill, 17 Nov 2026)", () => {
    expect(environmentHeaderFill("QA")).toBe("#E66C3780");
    expect(environmentHeaderFill("Hotfix")).toBe("#9831A850");
    expect(environmentHeaderFill("Nightly")).toBe("#AAAAAA60");
    expect(environmentHeaderFill("Budgeting")).toBe("#85AD3760");
    expect(environmentHeaderFill("Dev")).toBe("#ffffff");
    expect(environmentHeaderFill("Prod")).toBe("#ffffff");
    expect(environmentHeaderFill(undefined)).toBe("#ffffff");
    // The version sits under "Cloud" in Prod / Dev only, and under the environment name everywhere else.
    expect(brandVersionVisible("Prod")).toBe(true);
    expect(brandVersionVisible("Dev")).toBe(true);
    expect(brandVersionVisible("QA")).toBe(false);
    expect(environmentVersionVisible("QA")).toBe(true);
    expect(environmentVersionVisible("Prod")).toBe(false);
  });

  it("UT-HEADER-004b QA: salmon band, \"Quality Assurance\" + version before Help, no version under Cloud", () => {
    render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} environmentName="QA" appVersion="1.21.780" />
      </FluentProvider>,
    );
    // jsdom normalises the 8-digit hex to rgba().
    expect(screen.getByTestId("con_cmp_Header").style.backgroundColor).toMatch(/^rgba\(230, 108, 55, 0\.5\d*\)$/);
    expect(screen.getByTestId("con_cmp_Header_Title_4")).toHaveTextContent("Quality Assurance");
    expect(screen.getByTestId("con_cmp_Header_Version_4")).toHaveTextContent("Version 1.21.780");
    // No (i) before Help (D148, UT-HEADER-004).
    expect(screen.queryByTestId("ico_cmp_Header_Info_4")).toBeNull();
    // The only version line is the one before Help — none under "Cloud".
    expect(screen.getAllByText("Version 1.21.780")).toEqual([screen.getByTestId("con_cmp_Header_Version_4")]);
  });

  it("UT-HEADER-004c Prod: white band, version under Cloud, no environment name, version or icon before Help", () => {
    render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} environmentName="Prod" appVersion="1.21.780" />
      </FluentProvider>,
    );
    expect(screen.getByTestId("con_cmp_Header").style.backgroundColor).toBe("rgb(255, 255, 255)");
    // The one version line is the brand's, under "Cloud".
    expect(screen.getAllByText("Version 1.21.780")).toHaveLength(1);
    expect(screen.queryByTestId("con_cmp_Header_Title_4")).toBeNull();
    expect(screen.queryByTestId("con_cmp_Header_Version_4")).toBeNull();
    expect(screen.queryByTestId("ico_cmp_Header_Info_4")).toBeNull();
  });
});

describe("AppHeader Project Management shell (cmp_Header, 20 Oct 2026)", () => {
  it("UT-HEADER-005 the status text is the state for Abandoned / Inactive, else Active", () => {
    expect(projectStatusLabel(undefined)).toBe("");
    expect(projectStatusLabel("Cluster 2")).toBe("Active");
    expect(projectStatusLabel("Draft")).toBe("Active");
    expect(projectStatusLabel("Abandoned")).toBe("Abandoned");
    expect(projectStatusLabel("Inactive/ On-hold")).toBe("Inactive/ On-hold");
  });

  it("UT-HEADER-006 the status icon and colour follow ico_cmp_Header_ProjectStatus", () => {
    expect(projectStatusIcon("Cluster 1")).toBe("info");
    expect(projectStatusIcon("Abandoned")).toBe("blocked");
    expect(projectStatusIcon("Inactive/ On-hold")).toBe("lock");
    expect(projectStatusColour("Cluster 1")).toBe(`${palette.Success}60`);
    expect(projectStatusColour("Abandoned")).toBe(palette.akzent5);
    expect(projectStatusColour(undefined)).toBe("transparent");
  });

  it("UT-HEADER-007 the status line is hidden for a blank status and in QA / Prod", () => {
    expect(projectStatusVisible("Cluster 1", "Dev")).toBe(true);
    expect(projectStatusVisible("Cluster 1", undefined)).toBe(true);
    expect(projectStatusVisible("Cluster 1", "QA")).toBe(false);
    expect(projectStatusVisible("Cluster 1", "Prod")).toBe(false);
    expect(projectStatusVisible(undefined, "Dev")).toBe(false);
  });

  it("UT-HEADER-008 the PM title reads New Project with no project selected", () => {
    expect(pmHeaderTitle(undefined, undefined)).toBe("New Project");
    expect(pmHeaderTitle("p1", "Wirmighausen")).toBe("Wirmighausen");
    expect(pmHeaderTitle("p1", "")).toBeUndefined();
  });

  it("UT-HEADER-009 the back arrow and status line render only when supplied, and the arrow runs onBack", async () => {
    const onBack = vi.fn();
    const { unmount } = render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} environmentName="Dev"
          pageTitle="Wirmighausen" approvalState="Draft" projectStatus="Cluster 1" onBack={onBack} />
      </FluentProvider>,
    );
    await userEvent.click(screen.getByTestId("Image3"));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("con_cmp_Header_ProjectStatus")).toHaveTextContent("Active");
    unmount();
    // The Cost header: no arrow, no status line.
    render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} pageTitle="Wirmighausen" />
      </FluentProvider>,
    );
    expect(screen.queryByTestId("Image3")).toBeNull();
    expect(screen.queryByTestId("con_cmp_Header_ProjectStatus")).toBeNull();
  });

  /*
   * CA-21: the project name is `con_cmp_Header_HeaderText` (Size 20, Semibold) in BOTH canvas apps'
   * `cmp_Header`. The Cost name used to be a Fluent `Text` whose Griffel size (16 px) and colour beat
   * the stylesheet; the PM name, a plain span, got the 20 px rule. They must be the same kind of
   * element with the same shared class, and nothing on the Cost one may override it.
   */
  const titleOf = (name: string) => screen.getByTitle(name);

  it("UT-HEADER-010 the Cost project name is a plain span with the shared title class and no Fluent Text or Griffel class", () => {
    render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} pageTitle="Wirmighausen" />
      </FluentProvider>,
    );
    const title = titleOf("Wirmighausen");
    expect(title.tagName).toBe("SPAN");
    expect(title.textContent).toBe("Wirmighausen");
    expect(title.className).toBe("canvas-project-title");
    // Nothing that could win over the stylesheet: no Fluent `Text` class, no Griffel atomic class.
    expect(title.className).not.toMatch(/fui-Text|\bf[a-z0-9]{5,}\b/);
  });

  it("UT-HEADER-011 the PM project name carries the same shared title class", () => {
    render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} environmentName="Dev"
          pageTitle="Wirmighausen" approvalState="Draft" projectStatus="Cluster 1" onBack={() => undefined} />
      </FluentProvider>,
    );
    const title = titleOf("Wirmighausen");
    expect(title.tagName).toBe("SPAN");
    expect(title.classList.contains("canvas-project-title")).toBe(true);
    // Its only extra class is the PM-only spacing override.
    expect([...title.classList].sort()).toEqual(["canvas-pm-project-title", "canvas-project-title"]);
  });

  /*
   * What the stylesheet resolves to on both headers: 20 px, 600, identical. It does NOT reproduce the
   * original bug: jsdom does not model a browser's cascade between Fluent's runtime-injected (Griffel)
   * rules and a stylesheet, so a Fluent `Text` would still pass here. That guarantee is
   * UT-HEADER-010 (no Fluent `Text`, no Griffel class on the Cost name) and UT-HEADERCSS-001..003.
   */
  it("UT-HEADER-013 with the real stylesheet loaded, the Cost and PM names resolve to the same font", () => {
    const style = document.createElement("style");
    // `npm test` runs from the app folder (the same assumption the canvas-identity tests make).
    style.textContent = readFileSync(resolve(process.cwd(), "src/styles/canvas.css"), "utf8");
    document.head.appendChild(style);
    try {
      const fontOf = (el: HTMLElement) => {
        const c = window.getComputedStyle(el);
        return {
          size: c.fontSize, line: c.lineHeight, weight: c.fontWeight, colour: c.color, wrap: c.whiteSpace,
        };
      };
      const { unmount } = render(
        <FluentProvider theme={vsbTheme}>
          <AppHeader hasError={false} onReportProblem={() => undefined} pageTitle="Wirmighausen" />
        </FluentProvider>,
      );
      const cost = fontOf(titleOf("Wirmighausen"));
      unmount();
      render(
        <FluentProvider theme={vsbTheme}>
          <AppHeader hasError={false} onReportProblem={() => undefined} environmentName="Dev"
            pageTitle="Wirmighausen" approvalState="Draft" projectStatus="Cluster 1" onBack={() => undefined} />
        </FluentProvider>,
      );
      const pm = fontOf(titleOf("Wirmighausen"));
      // The canvas `con_cmp_Header_HeaderText`: Size 20, Semibold, in both apps.
      expect(cost.size).toBe("20px");
      expect(cost.weight).toBe("600");
      expect(cost).toEqual(pm);
    } finally {
      style.remove();
    }
  });

  it("UT-HEADER-012 a long name keeps its full text in the tooltip and is the same element on both headers", () => {
    const long = "Windpark Wirmighausen Erweiterung Nord Abschnitt II (Repowering)";
    const { unmount } = render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} pageTitle={long} />
      </FluentProvider>,
    );
    const cost = titleOf(long);
    expect(cost.getAttribute("title")).toBe(long);
    expect(cost.textContent).toBe(long);
    unmount();
    render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} pageTitle={long} onBack={() => undefined} />
      </FluentProvider>,
    );
    const pm = titleOf(long);
    expect(pm.tagName).toBe(cost.tagName);
    expect(pm.textContent).toBe(cost.textContent);
  });
});

describe("AppHeader logo click (Cost screens, D90)", () => {
  // Cost `cmp_Header.OnLogoClick` = `Launch(gblPMAppURL)` (`Capex Costs Screen.pa.yaml:2333-2335`).
  it("UT-HEADER-010 onLogoClick makes the logo a button that runs it, without the PM header chrome", async () => {
    const user = userEvent.setup();
    const onLogoClick = vi.fn();
    const { container } = render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} onLogoClick={onLogoClick} />
      </FluentProvider>,
    );
    await user.click(screen.getByTestId("img_cmp_Header_Button"));
    expect(onLogoClick).toHaveBeenCalledTimes(1);
    expect(container.querySelector("header")?.className).not.toContain("canvas-pm-header");
  });

  it("UT-HEADER-011 without a handler the logo is not a button", () => {
    render(
      <FluentProvider theme={vsbTheme}>
        <AppHeader hasError={false} onReportProblem={() => undefined} />
      </FluentProvider>,
    );
    expect(screen.queryByTestId("img_cmp_Header_Button")).toBeNull();
  });
});