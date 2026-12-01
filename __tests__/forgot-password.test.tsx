import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import ForgotPasswordScreen from "../app/(auth)/forgot-password";
import { supabase } from "../lib/supabase";

let mockParams: { email?: string } = {};
const mockRouter = { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));

jest.mock("expo-linking", () => ({
  createURL: (path: string) => `heynbr://${path.replace(/^\//, "")}`,
}));

// The real client needs .env, so only the call this screen makes is mocked.
jest.mock("../lib/supabase", () => ({
  supabase: { auth: { resetPasswordForEmail: jest.fn() } },
}));

const resetPasswordForEmail = supabase.auth.resetPasswordForEmail as jest.Mock;
const SUCCESS = "Check your email for a reset link.";

const emailInput = () => screen.getByPlaceholderText("you@example.com");
const sendButton = () => screen.getByRole("button", { name: "Send reset link" });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockParams = {};
  resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

it("shows the title and explanation", async () => {
  await render(<ForgotPasswordScreen />);

  expect(screen.getByText("Reset password")).toBeTruthy();
  expect(
    screen.getByText("Enter your email and we'll send you a link to set a new password.")
  ).toBeTruthy();
});

it("prefills the email passed from the login screen", async () => {
  mockParams = { email: "bryn@calvin.edu" };
  await render(<ForgotPasswordScreen />);

  expect(emailInput().props.value).toBe("bryn@calvin.edu");
});

it.each(["", "not-an-email", "bryn@calvin"])(
  "shows Enter a valid email for %j and does not send",
  async (email) => {
    await render(<ForgotPasswordScreen />);
    await fireEvent.changeText(emailInput(), email);

    await fireEvent.press(sendButton());

    expect(screen.getByText("Enter a valid email")).toBeTruthy();
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  }
);

it("sends the reset email with the reset-password redirect", async () => {
  await render(<ForgotPasswordScreen />);
  await fireEvent.changeText(emailInput(), "  bryn@calvin.edu ");

  await fireEvent.press(sendButton());

  expect(resetPasswordForEmail).toHaveBeenCalledWith("bryn@calvin.edu", {
    redirectTo: "heynbr://auth/reset-password",
  });
  expect(await screen.findByText(SUCCESS)).toBeTruthy();
});

it("shows the same message whether or not the email has an account", async () => {
  // Supabase answers both the same way; the screen must not tell them apart.
  for (const email of ["has-account@calvin.edu", "nobody@calvin.edu"]) {
    const view = await render(<ForgotPasswordScreen />);
    await fireEvent.changeText(emailInput(), email);
    await fireEvent.press(sendButton());

    expect(await screen.findByText(SUCCESS)).toBeTruthy();
    expect(screen.queryByText(/no account|not found/i)).toBeNull();
    await view.unmount();
  }
});

it("shows the error under the button when sending fails, and lets you retry", async () => {
  resetPasswordForEmail.mockResolvedValueOnce({ data: null, error: new Error("Network request failed") });
  await render(<ForgotPasswordScreen />);
  await fireEvent.changeText(emailInput(), "bryn@calvin.edu");

  await fireEvent.press(sendButton());

  expect(await screen.findByText("Network request failed")).toBeTruthy();
  expect(screen.queryByText(SUCCESS)).toBeNull();

  await fireEvent.press(sendButton());
  expect(await screen.findByText(SUCCESS)).toBeTruthy();
});

it("shows a fallback when the call throws without a message", async () => {
  resetPasswordForEmail.mockRejectedValueOnce({});
  await render(<ForgotPasswordScreen />);
  await fireEvent.changeText(emailInput(), "bryn@calvin.edu");

  await fireEvent.press(sendButton());

  expect(await screen.findByText("Something went wrong. Please try again.")).toBeTruthy();
});

it("disables the button while sending", async () => {
  let finish!: (v: unknown) => void;
  resetPasswordForEmail.mockReturnValueOnce(new Promise((r) => (finish = r)));
  await render(<ForgotPasswordScreen />);
  await fireEvent.changeText(emailInput(), "bryn@calvin.edu");

  await fireEvent.press(sendButton());

  expect(sendButton()).toBeDisabled();
  await fireEvent.press(sendButton());
  expect(resetPasswordForEmail).toHaveBeenCalledTimes(1);

  finish({ data: {}, error: null });
  expect(await screen.findByText(SUCCESS)).toBeTruthy();
});

it("goes back with goBack", async () => {
  await render(<ForgotPasswordScreen />);

  await fireEvent.press(screen.getByRole("button", { name: "Back" }));

  expect(mockRouter.back).toHaveBeenCalled();
});
