/**
 * The signed-in user, as the header badge shows them.
 *
 * `gblCurrentUser` (`App.pa.yaml`, the `Set(gblCurrentUser, {…})` in `OnStart`) is built from
 * two rows, and the badge reads both:
 *
 *   varCurrentUserProfile = LookUp(Users, 'Azure AD Object ID' = User().EntraObjectId)
 *     DisplayName <- 'Full Name'       (systemuser.fullname)
 *     Mail        <- 'Primary Email'   (systemuser.internalemailaddress)
 *
 *   CompanyName  = LookUp('Microsoft Entra IDs',
 *                         'A unique identifer for Microsoft Entra ID' = <that id>).'Company Name'
 *
 * `Microsoft Entra IDs` is the `aaduser` VIRTUAL table over Graph, keyed by the Entra object id —
 * which is why the badge's third row reads "Xebia / Xpirit" and not a Dataverse value.
 *
 * WHY THIS EXISTS RATHER THAN THE HOST CONTEXT. `getContext().user.fullName` returns the ENTRA
 * display name, which at VSB is "Singh Rajput, Shakti (external)". The canvas pill is
 * `"Hi " & User().FullName`, and `User().FullName` is the DATAVERSE row — "Shakti Singh Rajput".
 * Same person, two different strings, and the header was showing the wrong one.
 */
import { AadusersService } from "@/generated/services/AadusersService";
import { Office365UsersService } from "@/generated/services/Office365UsersService";
import { RolesService } from "@/generated/services/RolesService";
import { SystemusersService } from "@/generated/services/SystemusersService";
import { TeamsService } from "@/generated/services/TeamsService";
import { Vsb_countriesService } from "@/generated/services/Vsb_countriesService";
import { startupFlags } from "@/app/startupFlags";
import { loggedCall } from "@/platform/requestLog";
import { bootDvopt } from "./bootDvoptFlags";
import { fetchAll } from "./client";
import { and, eq, guid, or } from "./odata";
import { readChunked } from "./readChunks";

export interface CurrentUser {
  /** `systemuser.fullname` — the canvas' `User().FullName`. */
  fullName?: string;
  /** `systemuser.internalemailaddress` — `gblCurrentUser.Mail`. */
  mail?: string;
  /**
   * `systemuser.systemuserid` of the signed-in user. The comment author gate compares it with a comment's
   * `_createdby_value` (the canvas compares `'Created By'.'Primary Email'` with `User().Email`, D90).
   */
  systemUserId?: string;
  /** `aaduser.companyname` — `gblCurrentUser.CompanyName`, the badge's Home row. */
  companyName?: string;
  /**
   * `img_cmp_In_Header_UserImage.Image = User().Image`, as a `data:` URL.
   *
   * `User().Image` in the canvas is the user's MICROSOFT 365 profile photo, so that is what this is (Azure bug: the badge showed the
   * template picture although the user had set a photo): the Office 365 Users connector's `UserPhoto_V2` for the signed-in user's
   * Entra object id (`MICROSOFT_PROFILE_PHOTO`, D186). If Microsoft holds no photo for the user, or the call cannot be made, the
   * Dataverse `systemuser.entityimage` (base64, the older source) is used, and failing that nothing: the avatar then shows the
   * silhouette, which is what the canvas shows when `User().Image` is its default grey person bitmap.
   */
  photo?: string;
  /**
   * `gblCurrentUser.EditableCounties`, the badge's AddHome row — one entry per qualifying
   * ROLE, so a country the user holds two of those roles in appears twice. The canvas does
   * not dedupe (`France; France; Germany;` in the reference screenshot) because
   * `colDistinctCurrentUserTeamsRoles` is distinct over the whole role record, not over the
   * country.
   */
  editableCountries: string[];
  /** `gblCurrentUser.IsProjectDataAllCountries`, the badge's World row. */
  isProjectDataAllCountries: boolean;
  /**
   * `gblCurrentUser.IsApplicationAdministrator` — `Not(IsBlankOrError(First(Filter(
   * colDistinctCurrentUserTeamsRoles, Name = "VSB - Application Administrator"))))`.
   */
  isApplicationAdministrator: boolean;
  /** `gblCurrentUser.IsControllerOwnData` — the same test for "VSB - Controller Own Data". */
  isControllerOwnData: boolean;
}

/**
 * The role names `App.OnStart` keys the user profile off, verbatim.
 *
 *   IsProjectDataAllCountries: Not(IsBlankOrError(First(Filter(
 *       colDistinctCurrentUserTeamsRoles, Name = "VSB - Project Data All Countries"))))
 *
 *   colUserCountries: ForAll(Filter(colDistinctCurrentUserTeamsRoles,
 *       And(Not(IsBlank(Country)), Name in ["VSB - Project Manager Own Projects",
 *                                           "VSB - Project Data Own Country"])), {...})
 */
export const ROLE_ALL_COUNTRIES = "VSB - Project Data All Countries";
/** `gblCurrentUser.IsApplicationAdministrator`'s role name, verbatim. */
export const ROLE_APPLICATION_ADMINISTRATOR = "VSB - Application Administrator";
/** `gblCurrentUser.IsControllerOwnData`'s role name, verbatim. */
export const ROLE_CONTROLLER_OWN_DATA = "VSB - Controller Own Data";
export const ROLE_OWN_COUNTRY = [
  "VSB - Project Manager Own Projects",
  "VSB - Project Data Own Country",
] as const;

/** One of the user's effective security roles, reduced to what the badge needs. */
export interface UserRole {
  roleId: string;
  name: string;
  businessUnitId?: string;
}

/**
 * `colUserCountries` and `IsProjectDataAllCountries`, from a set of effective roles and the
 * country↔business-unit map.
 *
 * Pure so the two badge rows are testable without Dataverse. `colAllCurrentUserRoles` keeps
 * only roles whose name starts with "VSB", then `colDistinctCurrentUserTeamsRoles` takes the
 * distinct records — the same role reached both directly and through a team counts once,
 * which is what `roleId` dedupes here.
 */
export function badgeScopeFromRoles(
  roles: readonly UserRole[],
  countryByBusinessUnit: ReadonlyMap<string, string>,
): Pick<CurrentUser, "editableCountries" | "isProjectDataAllCountries" | "isApplicationAdministrator" | "isControllerOwnData"> {
  const seen = new Set<string>();
  const distinct = roles.filter((r) => {
    if (!r.name.startsWith("VSB") || seen.has(r.roleId)) return false;
    seen.add(r.roleId);
    return true;
  });

  const editableCountries = distinct
    .filter((r) => (ROLE_OWN_COUNTRY as readonly string[]).includes(r.name))
    .map((r) => (r.businessUnitId ? countryByBusinessUnit.get(r.businessUnitId) : undefined))
    .filter((name): name is string => Boolean(name));

  return {
    editableCountries,
    isProjectDataAllCountries: distinct.some((r) => r.name === ROLE_ALL_COUNTRIES),
    isApplicationAdministrator: distinct.some((r) => r.name === ROLE_APPLICATION_ADMINISTRATOR),
    isControllerOwnData: distinct.some((r) => r.name === ROLE_CONTROLLER_OWN_DATA),
  };
}

/**
 * `Language()` and the language half of `Lang`, formatted as the badge's second row:
 * `$"{gblCurrentUser.Language}, [{gblCurrentUser.Lang}]"` → `en-US, [en]`.
 *
 * `Language()` is the PLAYER's language, so the browser's is the faithful equivalent; there is
 * no Dataverse round trip behind this row in the canvas either.
 */
export function languageLabel(locale: string | undefined): string | undefined {
  const tag = (locale ?? "").trim();
  if (!tag) return undefined;
  const short = (tag.split("-")[0] ?? tag).toLowerCase();
  return `${tag}, [${short}]`;
}

/**
 * The only role names `badgeScopeFromRoles` reads (the three flags and the two own-country roles).
 * Every other role the user holds changes nothing the badge or the admin gate shows, so with
 * `startupFlags.parallelUserLookups` the server returns just these instead of every role (106 rows,
 * 46 kB in DEV). The comparison there stays exact (`===`); a server match that differs only in case
 * is still dropped, exactly as before.
 */
export const BADGE_ROLE_NAMES: readonly string[] = [
  ROLE_ALL_COUNTRIES, ROLE_APPLICATION_ADMINISTRATOR, ROLE_CONTROLLER_OWN_DATA, ...ROLE_OWN_COUNTRY,
];

/** The role query's `$filter`: the association the caller names, narrowed to the badge's roles when optimised. */
export function badgeRolesFilter(association: string | undefined): string | undefined {
  if (!startupFlags.parallelUserLookups) return association;
  return and(or(...BADGE_ROLE_NAMES.map((n) => eq("name", n))), association);
}

/**
 * D186: the badge picture is the user's Microsoft 365 profile photo, as the canvas `User().Image` is. `false` goes back to the
 * Dataverse `entityimage` only (the way back, no connector call).
 */
export const MICROSOFT_PROFILE_PHOTO = true;

/**
 * The connector answers with the photo's bytes as base64 text (some versions already as a `data:` URL). Returns a `data:` URL the
 * `<img>` can show, with the type read from the bytes' own signature (JPEG `/9j/`, PNG `iVBOR`, GIF `R0lG`; Microsoft 365 photos are
 * JPEG), or undefined for an empty answer or text that is not an image (an error body must never become a broken picture).
 */
export function photoDataUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const text = raw.trim();
  if (text.startsWith("data:image/")) return text.includes(",") && text.length > 40 ? text : undefined;
  const base64 = text.replace(/\s+/g, "");
  if (base64.length < 100 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return undefined;
  const type = base64.startsWith("iVBOR") ? "png" : base64.startsWith("R0lG") ? "gif" : "jpeg";
  return `data:image/${type};base64,${base64}`;
}

/**
 * The Microsoft 365 photo of the signed-in user. A user with no photo answers 404 and a failed call answers an error result:
 * both are "no photo" (undefined) here, never a thrown error, so the badge keeps its name, mail and rows (the same degrade-a-row
 * rule as the lookups below). Traced as a `[VSB]` read (CONVENTIONS rule 23); the count is 1 with a photo, 0 without.
 */
const readMicrosoftPhoto = (entraObjectId: string): Promise<string | undefined> =>
  loggedCall(
    "read", "Office 365 Users UserPhoto_V2",
    async () => {
      const result = await Office365UsersService.UserPhoto_V2(entraObjectId);
      return result.success ? photoDataUrl(result.data) : undefined;
    },
    (photo) => (photo ? 1 : 0),
  ).catch(() => undefined);

const readUserRow = (entraObjectId: string) => fetchAll(
  "look up the signed-in user",
  (o) => SystemusersService.getAll(o),
  {
    select: ["systemuserid", "fullname", "internalemailaddress", "entityimage"],
    filter: eq("azureactivedirectoryobjectid", entraObjectId),
    top: 1,
  },
).catch(() => []);

/*
 * The badge degrades a row at a time. `aaduser` is a virtual table served from Graph: it can be
 * slow, and it is not readable by every role. A failure there must cost the Home row only, not
 * the name and the mail beside it — so it is caught separately rather than sharing a `try`.
 */
const readDirectoryEntry = (entraObjectId: string) => fetchAll(
  "look up the signed-in user's directory entry",
  (o) => AadusersService.getAll(o),
  { select: ["aaduserid", "companyname"], filter: eq("id", entraObjectId), top: 1 },
).catch(() => []);

const readCountryBusinessUnits = () => fetchAll(
  "read the country list for the user's business units",
  (o) => Vsb_countriesService.getAll(o),
  { select: ["vsb_name", "_vsb_businessunit_value"] },
).catch(() => []);

/** The country rows the badge's business-unit map is built from (`vsb_name`, `_vsb_businessunit_value`). */
export type CountryBusinessUnitRow = { vsb_name?: string | null | undefined; _vsb_businessunit_value?: string | null | undefined };

export interface LoadCurrentUserOptions {
  /**
   * PB-06 (`COUNTRIES_ONE_KEY`): where the country rows come from. `useCurrentUser` passes the shared `vsb_countries` entry
   * (`qk.adminCountries`), so the map costs no request of its own when another screen has read the list. Absent, or with
   * the switch off: the user's own unkeyed read, as before. A failed read still costs the map only (it is caught like it was).
   */
  readCountries?: () => Promise<readonly CountryBusinessUnitRow[]>;
}

export async function loadCurrentUser(entraObjectId: string | undefined, options: LoadCurrentUserOptions = {}): Promise<CurrentUser> {
  if (!entraObjectId) {
    return {
      editableCountries: [], isProjectDataAllCountries: false,
      isApplicationAdministrator: false, isControllerOwnData: false,
    };
  }

  /*
   * D119. Of the five round trips this used to chain, only the roles and the teams
   * need the user row's id. The directory entry and the country map depend on nothing, so with the
   * switch on they start together with the user row (the chain is then user → teams → team roles,
   * three deep instead of five). Every read still catches its own failure, so none can reject.
   */
  const parallel = startupFlags.parallelUserLookups;
  const userRead = readUserRow(entraObjectId);
  // D186: independent of every other read, so it starts with them and is awaited last (it never rejects).
  const photoRead = MICROSOFT_PROFILE_PHOTO ? readMicrosoftPhoto(entraObjectId) : Promise.resolve(undefined);
  const directoryRead = parallel ? readDirectoryEntry(entraObjectId) : undefined;
  const countryRead = parallel
    ? (options.readCountries && bootDvopt().countriesOneKey
      ? options.readCountries().catch((): CountryBusinessUnitRow[] => [])
      : readCountryBusinessUnits())
    : undefined;

  const users = await userRead;
  const row = users[0];
  const aad = await (directoryRead ?? readDirectoryEntry(entraObjectId));

  /*
   * The user's EFFECTIVE roles — held directly, and through every team they belong to. The
   * canvas walks `colCurrentUserRoles` and `colCurrentUserTeamsDirect.'Security Roles'`; the
   * Web API equivalent is a lambda over each M:N navigation property.
   *
   * Every one of these is caught on its own, like the `aaduser` lookup above: `role` and
   * `team` are security tables that not every role can read, and losing them must cost the
   * badge's last two rows only — not the name, the mail and the business unit beside them.
   */
  const userId = row?.systemuserid;
  const scope = userId
    ? await loadBadgeScope(userId, countryRead).catch(() => undefined)
    : undefined;

  const microsoftPhoto = await photoRead;
  const photo = microsoftPhoto ?? (row?.entityimage ? `data:image/png;base64,${row.entityimage}` : undefined);

  return {
    fullName: row?.fullname ?? undefined,
    mail: row?.internalemailaddress ?? undefined,
    ...(userId ? { systemUserId: userId } : {}),
    companyName: aad[0]?.companyname ?? undefined,
    ...(photo ? { photo } : {}),
    editableCountries: scope?.editableCountries ?? [],
    isProjectDataAllCountries: scope?.isProjectDataAllCountries ?? false,
    isApplicationAdministrator: scope?.isApplicationAdministrator ?? false,
    isControllerOwnData: scope?.isControllerOwnData ?? false,
  };
}

const ROLE_SELECT = ["roleid", "name", "_businessunitid_value"];

async function loadBadgeScope(
  systemUserId: string,
  countryRead?: Promise<readonly CountryBusinessUnitRow[]>,
) {
  const id = guid(systemUserId);

  const direct = fetchAll(
    "read the signed-in user's security roles",
    (o) => RolesService.getAll(o),
    {
      select: ROLE_SELECT,
      filter: badgeRolesFilter(`systemuserroles_association/any(o:o/systemuserid eq ${id})`),
    },
  ).catch(() => []);

  const teams = await fetchAll(
    "read the signed-in user's teams",
    (o) => TeamsService.getAll(o),
    {
      select: ["teamid"],
      filter: `teammembership_association/any(o:o/systemuserid eq ${id})`,
    },
  ).catch(() => []);

  // `or` over a chunk of team ids rather than one request per team.
  const teamRoles = await readChunked(
    teams.map((t) => t.teamid).filter(Boolean),
    (ids) =>
      fetchAll(
        "read the roles of the signed-in user's teams",
        (o) => RolesService.getAll(o),
        {
          select: ROLE_SELECT,
          filter: badgeRolesFilter(or(...ids.map((t) => `teamroles_association/any(o:o/teamid eq ${guid(t)})`))),
        },
      ).catch(() => []),
  );

  const countries = await (countryRead ?? readCountryBusinessUnits());

  const countryByBusinessUnit = new Map<string, string>();
  for (const c of countries) {
    const bu = c._vsb_businessunit_value;
    if (bu && c.vsb_name) countryByBusinessUnit.set(bu, c.vsb_name);
  }

  const rows = [...(await direct), ...teamRoles.flat()];
  return badgeScopeFromRoles(
    rows.map((r) => ({
      roleId: r.roleid,
      name: r.name ?? "",
      ...(r._businessunitid_value ? { businessUnitId: r._businessunitid_value } : {}),
    })),
    countryByBusinessUnit,
  );
}
