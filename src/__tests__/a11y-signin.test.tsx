import type { ReactElement } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaProvider } from "react-native-safe-area-context";
import i18n from "@/i18n";
import { ThemeProvider } from "@/theme";
import { ToastProvider } from "@/components/ui";
import { ApiError } from "@/api/errors";

// Sign-in and two-step entry: field semantics for autofill and keyboards, and error text that tells the person what to do (recoverable).
const mockReplace = jest.fn(); const mockSignIn = jest.fn(); const mockSignInPassport = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), replace: mockReplace }) }));
jest.mock("@/auth/SessionProvider", () => ({ useSessions: () => ({ signIn: mockSignIn, signInPassport: mockSignInPassport, products: [] }) }));

import SignIn from "../../app/sign-in";

const wrap = (ui: ReactElement) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><ThemeProvider><ToastProvider>{ui}</ToastProvider></ThemeProvider></SafeAreaProvider>,
);
const toPassword = async () => { await wrap(<SignIn />); await fireEvent.press(screen.getByTestId("signin-method-password")); await fireEvent.changeText(screen.getByTestId("signin-email"), "a@b.test"); await fireEvent.changeText(screen.getByTestId("signin-password"), "pw"); };
const mfaRequired = () => new ApiError(403, "MFA_REQUIRED", "mfa");

beforeEach(async () => { jest.clearAllMocks(); await AsyncStorage.clear(); await act(async () => { await i18n.changeLanguage("en"); }); });

describe("password form field semantics", () => {
  it("email and password fields declare autofill hints, a return key and no autocorrect", async () => {
    await toPassword();
    const email = screen.getByTestId("signin-email").props; const pw = screen.getByTestId("signin-password").props;
    expect(email).toMatchObject({ autoComplete: "email", textContentType: "emailAddress", keyboardType: "email-address", autoCapitalize: "none", autoCorrect: false, returnKeyType: "next" });
    expect(pw).toMatchObject({ autoComplete: "password", textContentType: "password", secureTextEntry: true, returnKeyType: "go" });
    expect(email.accessibilityLabel).toBe("Email"); expect(pw.accessibilityLabel).toBe("Password");
  });
});

describe("two-step code entry is announced, autofillable and recoverable", () => {
  it("asks for the code in words, and the field offers the one-time-code autofill with a submit key", async () => {
    mockSignIn.mockRejectedValueOnce(mfaRequired());
    await toPassword();
    await fireEvent.press(screen.getByTestId("signin-submit"));
    const err = await screen.findByTestId("signin-error");
    expect(err.props.accessibilityRole).toBe("alert");
    expect(screen.getByText("Enter your verification code to continue.")).toBeTruthy();
    const f = screen.getByTestId("signin-mfa").props;
    expect(f).toMatchObject({ autoComplete: "one-time-code", textContentType: "oneTimeCode", keyboardType: "number-pad", returnKeyType: "go" });
    expect(f.accessibilityLabel).toBe("Verification code");
  });
  it("a wrong code says the code failed, not the password", async () => {
    mockSignIn.mockRejectedValueOnce(mfaRequired()).mockRejectedValueOnce(new ApiError(401, "UNAUTHORIZED", "x"));
    await toPassword();
    await fireEvent.press(screen.getByTestId("signin-submit"));
    await screen.findByTestId("signin-mfa");
    await fireEvent.changeText(screen.getByTestId("signin-mfa"), "000000");
    await fireEvent.press(screen.getByTestId("signin-submit"));
    await waitFor(() => expect(screen.getByText("That code did not work. Check it and try again.")).toBeTruthy());
    expect(screen.queryByText("Wrong email or password")).toBeNull();
    expect(screen.getByTestId("signin-mfa")).toBeTruthy(); // still there to retry
  });
  it("a wrong password before any code was asked still says wrong email or password", async () => {
    mockSignIn.mockRejectedValueOnce(new ApiError(401, "UNAUTHORIZED", "x"));
    await toPassword();
    await fireEvent.press(screen.getByTestId("signin-submit"));
    await waitFor(() => expect(screen.getByText("Wrong email or password")).toBeTruthy());
  });
  it("the same messages exist in Arabic", async () => {
    await act(async () => { await i18n.changeLanguage("ar"); });
    expect(i18n.t("signIn.mfaPrompt")).toBe("أدخل رمز التحقق للمتابعة.");
    expect(i18n.t("signIn.mfaInvalid")).toContain("غير صحيح");
  });
});
