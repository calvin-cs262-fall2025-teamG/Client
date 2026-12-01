import React from "react";
import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import CreateCommunity from "../app/create-community";

const mockRouter = { replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
}));

jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: jest.fn(),
}));

const mockCreateCommunity = jest.fn();
jest.mock("../context/CommunityContext", () => ({
  useCommunities: () => ({ createCommunity: mockCreateCommunity }),
}));

const created = { id: "c9", name: "Oak Hall", description: null, avatar_path: null };

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockCreateCommunity.mockResolvedValue(created);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const createButton = () => screen.getByRole("button", { name: "Create community" });

async function fill(name: string, description = "") {
  await fireEvent.changeText(screen.getByLabelText("Community name"), name);
  if (description) await fireEvent.changeText(screen.getByLabelText("Description"), description);
}

it("shows the header, photo picker, fields and owner note", async () => {
  await render(<CreateCommunity />);

  expect(screen.getByText("New community")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add photo (optional)" })).toBeTruthy();
  expect(screen.getByText("You'll be the owner and can approve who joins.")).toBeTruthy();
});

it.each(["", "   "])("shows an error for the name %j and does not create", async (name) => {
  await render(<CreateCommunity />);
  await fill(name);

  await fireEvent.press(createButton());

  expect(screen.getByText("Enter a community name")).toBeTruthy();
  expect(mockCreateCommunity).not.toHaveBeenCalled();
});

it("clears the name error once a name is typed", async () => {
  await render(<CreateCommunity />);
  await fireEvent.press(createButton());
  expect(screen.getByText("Enter a community name")).toBeTruthy();

  await fill("Oak Hall");

  expect(screen.queryByText("Enter a community name")).toBeNull();
});

it("creates without a photo, trimming the fields, and opens the new community", async () => {
  await render(<CreateCommunity />);
  await fill("  Oak Hall  ", "  Third floor  ");

  await fireEvent.press(createButton());

  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: "/community-info",
      params: { id: "c9", name: "Oak Hall" },
    })
  );
  expect(mockCreateCommunity).toHaveBeenCalledTimes(1);
  // No image argument at all without a photo.
  expect(mockCreateCommunity.mock.calls[0]).toEqual([
    { name: "Oak Hall", description: "Third floor" },
  ]);
});

it("leaves out an empty description", async () => {
  await render(<CreateCommunity />);
  await fill("Oak Hall", "   ");

  await fireEvent.press(createButton());

  await waitFor(() => expect(mockCreateCommunity).toHaveBeenCalled());
  expect(mockCreateCommunity.mock.calls[0]).toEqual([{ name: "Oak Hall", description: undefined }]);
});

it("creates with a photo and passes it as an image", async () => {
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: "file:///oak.jpg", mimeType: "image/jpeg" }],
  });
  const bytes = new ArrayBuffer(8);
  const fetchSpy = jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue({ arrayBuffer: async () => bytes } as unknown as Response);
  await render(<CreateCommunity />);

  await fireEvent.press(screen.getByRole("button", { name: "Add photo (optional)" }));
  expect(await screen.findByRole("button", { name: "Change photo" })).toBeTruthy();
  await fill("Oak Hall");
  await fireEvent.press(createButton());

  await waitFor(() => expect(mockCreateCommunity).toHaveBeenCalled());
  expect(fetchSpy).toHaveBeenCalledWith("file:///oak.jpg");
  expect(mockCreateCommunity).toHaveBeenCalledWith(
    { name: "Oak Hall", description: undefined },
    { data: bytes, ext: "jpeg" }
  );
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled());
});

it("shows a notify alert and stays when creating fails", async () => {
  mockCreateCommunity.mockRejectedValue(new Error("network"));
  await render(<CreateCommunity />);
  await fill("Oak Hall");

  await fireEvent.press(createButton());

  await waitFor(() =>
    expect(alertSpy).toHaveBeenCalledWith(
      "Couldn't create community",
      "Please try again.",
      expect.any(Array)
    )
  );
  expect(mockRouter.replace).not.toHaveBeenCalled();
  await waitFor(() => expect(createButton()).toBeEnabled());
});

it("disables the button while saving and ignores a second tap", async () => {
  let finish!: (value: typeof created) => void;
  mockCreateCommunity.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await render(<CreateCommunity />);
  await fill("Oak Hall");

  await fireEvent.press(createButton());
  await fireEvent.press(createButton());

  expect(createButton()).toBeDisabled();
  expect(mockCreateCommunity).toHaveBeenCalledTimes(1);

  finish(created);
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledTimes(1));
});

it("closes with goBack", async () => {
  await render(<CreateCommunity />);

  await fireEvent.press(screen.getByRole("button", { name: "Close" }));

  expect(mockRouter.back).toHaveBeenCalled();
});

it("goes Home when closed with no history", async () => {
  mockRouter.canGoBack.mockReturnValueOnce(false);
  await render(<CreateCommunity />);

  await fireEvent.press(screen.getByRole("button", { name: "Close" }));

  expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)");
});

describe("removing the photo", () => {
  function pickerReturns(uri: string) {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri, mimeType: "image/jpeg" }],
    });
  }

  it("shows the x only once a photo is picked", async () => {
    pickerReturns("file:///oak.jpg");
    await render(<CreateCommunity />);

    expect(screen.queryByRole("button", { name: "Remove photo" })).toBeNull();
    expect(screen.getByText("Add photo (optional)")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Add photo (optional)" }));

    expect(await screen.findByRole("button", { name: "Remove photo" })).toBeTruthy();
    expect(screen.getByText("Change photo")).toBeTruthy();
  });

  it("clears the photo without opening the picker, then creates with no image", async () => {
    pickerReturns("file:///oak.jpg");
    const fetchSpy = jest.spyOn(globalThis, "fetch");
    await render(<CreateCommunity />);
    await fireEvent.press(screen.getByRole("button", { name: "Add photo (optional)" }));
    await screen.findByRole("button", { name: "Remove photo" });

    await fireEvent.press(screen.getByRole("button", { name: "Remove photo" }));

    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Remove photo" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add photo (optional)" })).toBeTruthy();
    expect(screen.getByText("Add photo (optional)")).toBeTruthy();

    await fill("Oak Hall");
    await fireEvent.press(createButton());

    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled());
    expect(mockCreateCommunity.mock.calls[0]).toEqual([{ name: "Oak Hall", description: undefined }]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("still picks a different photo when the photo itself is tapped", async () => {
    pickerReturns("file:///oak.jpg");
    await render(<CreateCommunity />);
    await fireEvent.press(screen.getByRole("button", { name: "Add photo (optional)" }));
    await screen.findByRole("button", { name: "Remove photo" });

    pickerReturns("file:///pine.jpg");
    await fireEvent.press(screen.getByRole("button", { name: "Change photo" }));

    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Remove photo" })).toBeTruthy();

    // The upload reads the second photo, not the first.
    const bytes = new ArrayBuffer(8);
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue({ arrayBuffer: async () => bytes } as unknown as Response);
    await fill("Oak Hall");
    await fireEvent.press(createButton());

    await waitFor(() => expect(mockCreateCommunity).toHaveBeenCalled());
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith("file:///pine.jpg");
  });
});
