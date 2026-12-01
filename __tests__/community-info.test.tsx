import React from "react";
import { Alert, type AlertButton } from "react-native";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react-native";
import CommunityInfo from "../app/community-info";
import * as api from "../services/supabase_service";
import type { CommunityMemberRole } from "../services/supabase_service";

const mockRouter = { dismissTo: jest.fn() };
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "c1" }),
  useRouter: () => mockRouter,
}));

jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "me" } }),
}));

const mockLeaveCommunity = jest.fn();
jest.mock("../context/DatabaseContext", () => ({
  useDatabase: () => ({ leaveCommunity: mockLeaveCommunity }),
}));

// A factory mock keeps the real supabase client (which needs .env) from loading.
jest.mock("../services/supabase_service", () => ({
  communities: { getById: jest.fn() },
  community_members: {
    getByCommunity: jest.fn(),
    getPendingByCommunity: jest.fn(),
    approve: jest.fn(),
    decline: jest.fn(),
    setRole: jest.fn(),
    remove: jest.fn(),
  },
  profiles: { getById: jest.fn() },
}));

const ok = (data: unknown) => Promise.resolve({ data, error: null });
const mocked = (fn: unknown) => fn as jest.Mock;

const names: Record<string, string> = {
  me: "Bryn",
  o1: "Zed",
  a1: "Yara",
  a2: "Abe",
  m1: "Cleo",
  p1: "Pia",
  p2: "Quinn",
};

// Listed out of order on purpose; the screen sorts them
function membersWithMyRole(myRole: CommunityMemberRole) {
  return [
    { user_id: "m1", role: "member" },
    { user_id: "a1", role: "admin" },
    { user_id: "me", role: myRole },
    { user_id: "a2", role: "admin" },
    ...(myRole === "owner" ? [] : [{ user_id: "o1", role: "owner" }]),
  ];
}

let alertSpy: jest.SpyInstance;

// confirm() waits for an answer, so the alert answers the leave question with
// buttonText as soon as it opens. Other alerts are dismissed with their only button.
const answerLeaveWith = (buttonText: string) =>
  alertSpy.mockImplementation((title, _msg, buttons?: AlertButton[]) => {
    const answer = title === "Leave community?" ? buttonText : buttons?.[0]?.text;
    buttons?.find((b) => b.text === answer)?.onPress?.();
  });

async function renderAs(myRole: CommunityMemberRole) {
  mocked(api.community_members.getByCommunity).mockImplementation(() =>
    ok(membersWithMyRole(myRole))
  );
  await render(<CommunityInfo />);
  await screen.findByText("Knollcrest");
}

// The name, plus " (you)" for the current user
const memberNames = () =>
  screen
    .getAllByText(/^(Bryn|Zed|Yara|Abe|Cleo|Pia|Quinn)/)
    .map((el) => ([] as unknown[]).concat(el.props.children).join(""));

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  mocked(api.communities.getById).mockImplementation(() =>
    ok({ id: "c1", name: "Knollcrest", description: null, avatar_path: null })
  );
  mocked(api.profiles.getById).mockImplementation((id: string) =>
    ok({ id, display_name: names[id], avatar_path: null })
  );
  mockLeaveCommunity.mockResolvedValue(undefined);
  mocked(api.community_members.getPendingByCommunity).mockImplementation(() =>
    ok([
      { user_id: "p2", role: "member", status: "pending" },
      { user_id: "p1", role: "member", status: "pending" },
    ])
  );
  for (const fn of ["approve", "decline", "setRole", "remove"] as const) {
    mocked(api.community_members[fn]).mockImplementation(() => ok(null));
  }
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("leaving", () => {
  it("stops an owner with an alert and does not leave", async () => {
    await renderAs("owner");

    await fireEvent.press(screen.getByText("Leave community"));

    expect(alertSpy).toHaveBeenCalledWith(
      "You're the owner",
      "Owners can't leave a community yet.",
      expect.any(Array)
    );
    expect(mockLeaveCommunity).not.toHaveBeenCalled();
  });

  it.each(["admin", "member"] as const)("lets the %s role leave after confirming", async (role) => {
    answerLeaveWith("Leave");
    await renderAs(role);

    await fireEvent.press(screen.getByText("Leave community"));

    expect(alertSpy).toHaveBeenCalledWith(
      "Leave community?",
      "You'll stop seeing messages in Knollcrest.",
      expect.any(Array)
    );
    await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith("/chat"));
    expect(mockLeaveCommunity).toHaveBeenCalledWith("c1");
  });

  it("does not leave when the confirmation is cancelled", async () => {
    answerLeaveWith("Cancel");
    await renderAs("member");

    await fireEvent.press(screen.getByText("Leave community"));

    expect(alertSpy).toHaveBeenCalledWith("Leave community?", expect.any(String), expect.any(Array));
    expect(mockLeaveCommunity).not.toHaveBeenCalled();
  });

  it("shows the Couldn't leave alert when leaving fails", async () => {
    mockLeaveCommunity.mockRejectedValue(new Error("network"));
    answerLeaveWith("Leave");
    await renderAs("member");

    await fireEvent.press(screen.getByText("Leave community"));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith("Couldn't leave", "Please try again.", expect.any(Array))
    );
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });
});

describe("members", () => {
  it("labels owners and admins, not members, and marks you", async () => {
    await renderAs("member");

    expect(screen.getAllByText("Owner")).toHaveLength(1);
    expect(screen.getAllByText("Admin")).toHaveLength(2);
    expect(screen.queryByText("Member")).toBeNull();
    expect(memberNames()).toContain("Bryn (you)");
    expect(memberNames().filter((n) => n.endsWith("(you)"))).toHaveLength(1);
  });

  it("sorts owner, then admins, then members, by name within each role", async () => {
    await renderAs("member");

    expect(memberNames()).toEqual(["Zed", "Abe", "Yara", "Bryn (you)", "Cleo"]);
  });

  it("shows Couldn't load this community when loading fails", async () => {
    mocked(api.communities.getById).mockImplementation(() =>
      Promise.resolve({ data: null, error: { message: "permission denied" } })
    );
    mocked(api.community_members.getByCommunity).mockImplementation(() => ok([]));

    await render(<CommunityInfo />);

    expect(await screen.findByText("Couldn't load this community.")).toBeTruthy();
    expect(screen.queryByText("Leave community")).toBeNull();
  });
});

// A promise the test settles by hand, to observe the in-between state.
function deferred() {
  let resolve!: (v: { data: unknown; error: unknown }) => void;
  const promise = new Promise<{ data: unknown; error: unknown }>((r) => (resolve = r));
  return { promise, resolve };
}

const fail = () => Promise.resolve({ data: null, error: { message: "permission denied" } });

const memberCount = () => screen.getByText(/^\d+ members?$/).props.children.join("");

// Answers confirm() for "Remove ..." with buttonText; dismisses anything else.
const answerRemoveWith = (buttonText: string) =>
  alertSpy.mockImplementation((title: string, _msg, buttons?: AlertButton[]) => {
    const answer = title.startsWith("Remove ") ? buttonText : buttons?.[0]?.text;
    buttons?.find((b) => b.text === answer)?.onPress?.();
  });

const optionsButtons = () => screen.queryAllByLabelText(/^Options for /);

async function openOptions(name: string) {
  await fireEvent.press(screen.getByLabelText(`Options for ${name}`));
}

describe("requests to join", () => {
  it.each(["owner", "admin"] as const)("shows requests to the %s, sorted by name", async (role) => {
    await renderAs(role);

    expect(await screen.findByText("Requests to join (2)")).toBeTruthy();
    expect(api.community_members.getPendingByCommunity).toHaveBeenCalledWith("c1");
    const pia = screen.getByTestId("request-p1");
    expect(within(pia).getByText("Pia")).toBeTruthy();
    expect(within(pia).getByLabelText("Approve Pia")).toBeTruthy();
    expect(within(pia).getByLabelText("Decline Pia")).toBeTruthy();
    expect(memberNames().slice(0, 2)).toEqual(["Pia", "Quinn"]);
  });

  it("is not loaded or shown for a member", async () => {
    await renderAs("member");

    expect(api.community_members.getPendingByCommunity).not.toHaveBeenCalled();
    expect(screen.queryByText(/Requests to join/)).toBeNull();
    expect(screen.queryByLabelText(/^Approve /)).toBeNull();
  });

  it("is hidden when there are no requests", async () => {
    mocked(api.community_members.getPendingByCommunity).mockImplementation(() => ok([]));
    await renderAs("owner");

    expect(screen.queryByText(/Requests to join/)).toBeNull();
  });

  it("approves: the row moves into Members as a Member and the count goes up", async () => {
    await renderAs("admin");
    expect(memberCount()).toBe("5 members");

    await fireEvent.press(screen.getByLabelText("Approve Pia"));

    await waitFor(() => expect(screen.queryByTestId("request-p1")).toBeNull());
    expect(api.community_members.approve).toHaveBeenCalledWith("c1", "p1");
    expect(screen.getByText("Requests to join (1)")).toBeTruthy();
    const row = screen.getByTestId("member-p1");
    expect(within(row).getByText("Pia")).toBeTruthy();
    expect(within(row).queryByText(/Owner|Admin/)).toBeNull();
    expect(memberCount()).toBe("6 members");
  });

  it("declines: the row disappears and Members is unchanged", async () => {
    await renderAs("owner");

    await fireEvent.press(screen.getByLabelText("Decline Pia"));

    await waitFor(() => expect(screen.queryByTestId("request-p1")).toBeNull());
    expect(api.community_members.decline).toHaveBeenCalledWith("c1", "p1");
    expect(api.community_members.approve).not.toHaveBeenCalled();
    expect(screen.queryByTestId("member-p1")).toBeNull();
    expect(memberCount()).toBe("4 members");
  });

  it("hides the section once the last request is handled", async () => {
    mocked(api.community_members.getPendingByCommunity).mockImplementation(() =>
      ok([{ user_id: "p1", role: "member", status: "pending" }])
    );
    await renderAs("owner");

    await fireEvent.press(screen.getByLabelText("Decline Pia"));

    await waitFor(() => expect(screen.queryByText(/Requests to join/)).toBeNull());
  });

  it.each([
    ["Approve", "approve", "Couldn't approve"],
    ["Decline", "decline", "Couldn't decline"],
  ] as const)("%s failure shows an error and keeps the row", async (label, fn, title) => {
    mocked(api.community_members[fn]).mockImplementation(fail);
    await renderAs("owner");

    await fireEvent.press(screen.getByLabelText(`${label} Pia`));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(title, "Please try again.", expect.any(Array))
    );
    expect(screen.getByTestId("request-p1")).toBeTruthy();
    expect(screen.queryByTestId("member-p1")).toBeNull();
    expect(screen.getByLabelText(`${label} Pia`)).toBeEnabled();
  });

  it("disables only that row's buttons while the call runs", async () => {
    const call = deferred();
    mocked(api.community_members.approve).mockImplementation(() => call.promise);
    await renderAs("owner");

    await fireEvent.press(screen.getByLabelText("Approve Pia"));

    expect(screen.getByLabelText("Approve Pia")).toBeDisabled();
    expect(screen.getByLabelText("Decline Pia")).toBeDisabled();
    expect(screen.getByLabelText("Approve Quinn")).toBeEnabled();

    await fireEvent.press(screen.getByLabelText("Approve Pia"));
    await fireEvent.press(screen.getByLabelText("Decline Pia"));
    expect(api.community_members.approve).toHaveBeenCalledTimes(1);
    expect(api.community_members.decline).not.toHaveBeenCalled();

    call.resolve({ data: null, error: null });
    await waitFor(() => expect(screen.queryByTestId("request-p1")).toBeNull());
  });
});

describe("member actions", () => {
  it("gives an owner Make Admin / Remove as Admin / Remove on everyone but themselves", async () => {
    await renderAs("owner");

    expect(screen.queryByLabelText("Options for Bryn")).toBeNull();
    expect(optionsButtons()).toHaveLength(3); // Abe, Yara, Cleo

    await openOptions("Cleo");
    expect(screen.getByText("Make Admin")).toBeTruthy();
    expect(screen.getByText("Remove from community")).toBeTruthy();
    expect(screen.queryByText("Remove as Admin")).toBeNull();
    await fireEvent.press(screen.getByText("Cancel"));

    await openOptions("Abe");
    expect(screen.getByText("Remove as Admin")).toBeTruthy();
    expect(screen.getByText("Remove from community")).toBeTruthy();
    expect(screen.queryByText("Make Admin")).toBeNull();
  });

  it("gives an admin only Remove, only on members, never on the owner or admins", async () => {
    await renderAs("admin");

    expect(optionsButtons()).toHaveLength(1);
    expect(screen.getByLabelText("Options for Cleo")).toBeTruthy();
    expect(screen.queryByLabelText("Options for Zed")).toBeNull();
    expect(screen.queryByLabelText("Options for Abe")).toBeNull();
    expect(screen.queryByLabelText("Options for Bryn")).toBeNull();

    await openOptions("Cleo");
    expect(screen.getByText("Remove from community")).toBeTruthy();
    expect(screen.queryByText("Make Admin")).toBeNull();
    expect(screen.queryByText("Remove as Admin")).toBeNull();
  });

  it("gives a member no admin controls", async () => {
    await renderAs("member");

    expect(optionsButtons()).toHaveLength(0);
  });

  it("makes a member an Admin without confirming", async () => {
    await renderAs("owner");

    await openOptions("Cleo");
    await fireEvent.press(screen.getByText("Make Admin"));

    await waitFor(() =>
      expect(within(screen.getByTestId("member-m1")).getByText("Admin")).toBeTruthy()
    );
    expect(api.community_members.setRole).toHaveBeenCalledWith("c1", "m1", "admin");
    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getAllByText("Admin")).toHaveLength(3);
  });

  it("changes an Admin back to Member", async () => {
    await renderAs("owner");

    await openOptions("Yara");
    await fireEvent.press(screen.getByText("Remove as Admin"));

    await waitFor(() =>
      expect(within(screen.getByTestId("member-a1")).queryByText("Admin")).toBeNull()
    );
    expect(api.community_members.setRole).toHaveBeenCalledWith("c1", "a1", "member");
    expect(memberNames()).toEqual(["Pia", "Quinn", "Bryn (you)", "Abe", "Cleo", "Yara"]);
  });

  it("shows an error and keeps the label when changing a role fails", async () => {
    mocked(api.community_members.setRole).mockImplementation(fail);
    await renderAs("owner");

    await openOptions("Cleo");
    await fireEvent.press(screen.getByText("Make Admin"));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith("Couldn't change role", "Please try again.", expect.any(Array))
    );
    expect(within(screen.getByTestId("member-m1")).queryByText("Admin")).toBeNull();
  });

  it("removes a member after a destructive confirmation and lowers the count", async () => {
    answerRemoveWith("Remove");
    await renderAs("admin");
    expect(memberCount()).toBe("5 members");

    await openOptions("Cleo");
    await fireEvent.press(screen.getByText("Remove from community"));

    expect(alertSpy).toHaveBeenCalledWith(
      "Remove Cleo?",
      "Cleo will lose access to Knollcrest.",
      expect.arrayContaining([expect.objectContaining({ text: "Remove", style: "destructive" })])
    );
    await waitFor(() => expect(screen.queryByTestId("member-m1")).toBeNull());
    expect(api.community_members.remove).toHaveBeenCalledWith("c1", "m1");
    expect(memberCount()).toBe("4 members");
  });

  it("does nothing when removal is cancelled", async () => {
    answerRemoveWith("Cancel");
    await renderAs("owner");

    await openOptions("Abe");
    await fireEvent.press(screen.getByText("Remove from community"));

    expect(alertSpy).toHaveBeenCalledWith("Remove Abe?", expect.any(String), expect.any(Array));
    expect(api.community_members.remove).not.toHaveBeenCalled();
    expect(screen.getByTestId("member-a2")).toBeTruthy();
    expect(memberCount()).toBe("4 members");
  });

  it("shows an error and keeps the member when removal fails", async () => {
    answerRemoveWith("Remove");
    mocked(api.community_members.remove).mockImplementation(fail);
    await renderAs("owner");

    await openOptions("Cleo");
    await fireEvent.press(screen.getByText("Remove from community"));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith("Couldn't remove", "Please try again.", expect.any(Array))
    );
    expect(screen.getByTestId("member-m1")).toBeTruthy();
  });
});

describe("refreshing", () => {
  it("reloads members and requests", async () => {
    await renderAs("owner");
    expect(api.community_members.getByCommunity).toHaveBeenCalledTimes(1);
    expect(api.community_members.getPendingByCommunity).toHaveBeenCalledTimes(1);

    mocked(api.community_members.getPendingByCommunity).mockImplementation(() =>
      ok([{ user_id: "p2", role: "member", status: "pending" }])
    );
    const list = screen.getByTestId("community-info-list");
    await act(() => list.props.refreshControl.props.onRefresh());

    await waitFor(() => expect(screen.getByText("Requests to join (1)")).toBeTruthy());
    expect(api.community_members.getByCommunity).toHaveBeenCalledTimes(2);
    expect(api.community_members.getPendingByCommunity).toHaveBeenCalledTimes(2);
  });
});
