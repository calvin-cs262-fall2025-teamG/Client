import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { authStyles as styles } from "../../constants/authStyles";
import { supabase } from "../../lib/supabase";
import { MIN_PASSWORD_LENGTH } from "../../utils/validation";

const INVALID_LINK = "This reset link is invalid or has expired.";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// Opened from the password reset email. The link's ?code= is exchanged for a
// session the same way app/auth/callback.tsx does, then the user sets a new
// password. Nothing in the app redirects a signed-in user away from here.
export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{
    code?: string;
    error?: string;
    error_description?: string;
  }>();
  const router = useRouter();
  const handled = useRef(false);

  const authCode = first(params.code);
  const authError = first(params.error);
  const authErrorDescription = first(params.error_description);

  const paramError =
    authError || !authCode
      ? authErrorDescription ||
        (authError ? INVALID_LINK : "The reset link is missing its sign-in code.")
      : null;

  const [exchangeMessage, setExchangeMessage] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const linkMessage = paramError ?? exchangeMessage;

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (paramError || !authCode || handled.current) return;
    handled.current = true;

    void supabase.auth
      .exchangeCodeForSession(authCode)
      .then(({ error: exchangeError, data }) => {
        if (exchangeError || !data.session) {
          setExchangeMessage(exchangeError?.message || INVALID_LINK);
          return;
        }
        setReady(true);
      })
      .catch((exchangeError: unknown) => {
        setExchangeMessage(
          exchangeError instanceof Error ? exchangeError.message : INVALID_LINK,
        );
      });
  }, [authCode, paramError]);

  const handleSave = async () => {
    if (saving) return;
    if (password.length < MIN_PASSWORD_LENGTH) {
      setFormError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
      return;
    }
    if (password !== confirmPassword) {
      setFormError("Passwords don't match");
      return;
    }
    setFormError(null);

    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      router.replace("/(tabs)");
    } catch (e) {
      console.error("Failed to update password:", e);
      setFormError(
        e instanceof Error && e.message ? e.message : "Couldn't save your password. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const passwordField = (
    label: string,
    value: string,
    onChange: (text: string) => void,
    extraLabelStyle?: object,
  ) => (
    <>
      <Text style={[styles.label, extraLabelStyle]}>{label}</Text>
      <View style={styles.inputRow}>
        <Ionicons name="lock-closed-outline" size={18} color="#6b7280" style={styles.inputIcon} />
        <TextInput
          style={styles.input}
          placeholder={label}
          placeholderTextColor="#a38f82"
          secureTextEntry
          autoComplete="new-password"
          value={value}
          onChangeText={(text) => {
            onChange(text);
            if (formError) setFormError(null);
          }}
          editable={!saving}
          accessibilityLabel={label}
        />
      </View>
    </>
  );

  let body: React.ReactNode;
  if (linkMessage) {
    body = (
      <View style={styles.centered}>
        <Text style={styles.formTitle}>Reset link failed</Text>
        <Text style={styles.successText}>{linkMessage}</Text>
        <TouchableOpacity
          style={[styles.button, { alignSelf: "stretch" }]}
          onPress={() => router.replace("/(auth)/login")}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>Back to sign in</Text>
        </TouchableOpacity>
      </View>
    );
  } else if (!ready) {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#d57834" />
        <Text style={styles.successText}>Checking your reset link...</Text>
      </View>
    );
  } else {
    body = (
      <>
        <Text style={styles.formTitle}>Set a new password</Text>
        <Text style={styles.formSubtitle}>
          Use at least {MIN_PASSWORD_LENGTH} characters.
        </Text>

        {passwordField("New password", password, setPassword)}
        {passwordField("Confirm password", confirmPassword, setConfirmPassword, styles.labelSpacing)}

        {formError && <Text style={styles.errorText}>{formError}</Text>}

        <TouchableOpacity
          style={[styles.button, saving && styles.buttonDisabled]}
          onPress={() => void handleSave()}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Save password"
          accessibilityState={{ disabled: saving, busy: saving }}
        >
          {saving ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.buttonText}>Save password</Text>
          )}
        </TouchableOpacity>
      </>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.authCard}>{body}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
