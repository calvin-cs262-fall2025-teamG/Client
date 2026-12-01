import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import ResetPasswordScreen from "../app/auth/reset-password";
import { supabase } from "../lib/supabase";

let mockParams: Record<string, string | undefined> = {};
const mockRouter = { replace: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));

// The real client needs .env, so only the calls this screen makes are mocked.
jest.mock("../lib/supabase", () => ({
  supabase: { auth: { exchangeCodeForSession: jest.fn(), updateUser: jest.fn() } },
}));

const exchangeCodeForSession = supabase.auth.exchangeCodeForSession as jest.Mock;
const updateUser = supabase.auth.updateUser as jest.Mock;
const INVALID = "This reset link is invalid or has expired.";

const saveButton = () => screen.getByRole("button", { name: "Save password" });

async function renderWithValidLink() {
  await render(<ResetPasswordScreen />);
  await screen.findByText("Set a new password");
}

async function enterPasswords(password: string, confirm = password) {
  await fireEvent.changeText(screen.getByLabelText("New password"), password);
  await fireEvent.changeText(screen.getByLabelText("Confirm password"), confirm);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockParams = { code: "abc123" };
  exchangeCodeForSession.mockResolvedValue({ data: { session: { access_token: "t" } }, error: null });
  updateUser.mockResolvedValue({ data: { user: {} }, error: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("the reset link", () => {
  it("exchanges the code once and shows the new password form", async () => {
    await renderWithValidLink();

    expect(exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc123");
    expect(screen.getByLabelText("New password")).toBeTruthy();
    expect(screen.getByLabelText("Confirm password")).toBeTruthy();
  });

  it("shows a spinner while the link is checked", async () => {
    exchangeCodeForSession.mockReturnValue(new Promise(() => {}));
    await render(<ResetPasswordScreen />);

    expect(screen.getByText("Checking your reset link...")).toBeTruthy();
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("shows the invalid/expired message when the exchange fails without a message", async () => {
    exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: null });
    await render(<ResetPasswordScreen />);

    expect(await screen.findByText(INVALID)).toBeTruthy();
    expect(screen.getByText("Reset link failed")).toBeTruthy();
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("shows the server's message when the exchange returns an error", async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { session: null },
      error: new Error("Email link is invalid or has expired"),
    });
    await render(<ResetPasswordScreen />);

    expect(await screen.findByText("Email link is invalid or has expired")).toBeTruthy();
  });

  it("shows the invalid/expired message when the link carries an error", async () => {
    mockParams = { error: "access_denied" };
    await render(<ResetPasswordScreen />);

    expect(screen.getByText(INVALID)).toBeTruthy();
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("prefers the link's error_description", async () => {
    mockParams = { error: "access_denied", error_description: "Token has expired" };
    await render(<ResetPasswordScreen />);

    expect(screen.getByText("Token has expired")).toBeTruthy();
  });

  it("says the code is missing when there is none", async () => {
    mockParams = {};
    await render(<ResetPasswordScreen />);

    expect(screen.getByText("The reset link is missing its sign-in code.")).toBeTruthy();
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("goes back to sign in from a failed link", async () => {
    mockParams = { error: "access_denied" };
    await render(<ResetPasswordScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Back to sign in" }));

    expect(mockRouter.replace).toHaveBeenCalledWith("/(auth)/login");
  });
});

describe("setting the new password", () => {
  it("rejects a password shorter than 8 characters", async () => {
    await renderWithValidLink();
    await enterPasswords("short12");

    await fireEvent.press(saveButton());

    expect(screen.getByText("Password must be at least 8 characters")).toBeTruthy();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("shows Passwords don't match when they differ", async () => {
    await renderWithValidLink();
    await enterPasswords("longenough1", "longenough2");

    await fireEvent.press(saveButton());

    expect(screen.getByText("Passwords don't match")).toBeTruthy();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("saves with updateUser and goes to the app", async () => {
    await renderWithValidLink();
    await enterPasswords("longenough1");

    await fireEvent.press(saveButton());

    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)"));
    expect(updateUser).toHaveBeenCalledWith({ password: "longenough1" });
  });

  it("accepts exactly 8 characters", async () => {
    await renderWithValidLink();
    await enterPasswords("12345678");

    await fireEvent.press(saveButton());

    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ password: "12345678" }));
  });

  it("shows the error and stays when saving fails", async () => {
    updateUser.mockResolvedValue({
      data: { user: null },
      error: new Error("New password should be different from the old password."),
    });
    await renderWithValidLink();
    await enterPasswords("longenough1");

    await fireEvent.press(saveButton());

    expect(
      await screen.findByText("New password should be different from the old password.")
    ).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(saveButton()).toBeEnabled();
  });

  it("disables Save while saving", async () => {
    let finish!: (v: unknown) => void;
    updateUser.mockReturnValue(new Promise((r) => (finish = r)));
    await renderWithValidLink();
    await enterPasswords("longenough1");

    await fireEvent.press(saveButton());
    await fireEvent.press(saveButton());

    expect(saveButton()).toBeDisabled();
    expect(updateUser).toHaveBeenCalledTimes(1);

    finish({ data: { user: {} }, error: null });
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)"));
  });
});
