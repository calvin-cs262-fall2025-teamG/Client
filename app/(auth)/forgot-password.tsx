import { Ionicons } from "@expo/vector-icons";
import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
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
import { goBack } from "../../utils/navigation";
import { isValidEmail } from "../../utils/validation";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { email: initialEmail } = useLocalSearchParams<{ email?: string }>();

  const [email, setEmail] = useState(
    (Array.isArray(initialEmail) ? initialEmail[0] : initialEmail) ?? "",
  );
  const [emailError, setEmailError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSend = async () => {
    if (sending) return;
    setSendError(null);
    const trimmed = email.trim();
    if (!isValidEmail(trimmed)) {
      setEmailError("Enter a valid email");
      return;
    }
    setEmailError(null);

    setSending(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: Linking.createURL("/auth/reset-password"),
      });
      if (error) throw error;
      // Shown whether or not the address has an account, so the screen
      // can't be used to find out who has signed up.
      setSent(true);
    } catch (e) {
      console.error("Password reset request failed:", e);
      setSendError(
        e instanceof Error && e.message ? e.message : "Something went wrong. Please try again.",
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => goBack(router)}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={22} color="#4d3a2e" />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.authCard}>
            <Text style={styles.formTitle}>Reset password</Text>

            {sent ? (
              <View style={styles.centered}>
                <Ionicons name="mail-open-outline" size={40} color="#d57834" />
                <Text style={styles.successText}>Check your email for a reset link.</Text>
              </View>
            ) : (
              <>
                <Text style={styles.formSubtitle}>
                  Enter your email and we&apos;ll send you a link to set a new password.
                </Text>

                <Text style={styles.label}>Email address</Text>
                <View style={styles.inputRow}>
                  <Ionicons
                    name="mail-outline"
                    size={18}
                    color="#6b7280"
                    style={styles.inputIcon}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="you@example.com"
                    placeholderTextColor="#9ca3af"
                    autoCapitalize="none"
                    autoComplete="email"
                    keyboardType="email-address"
                    value={email}
                    onChangeText={(text) => {
                      setEmail(text);
                      if (emailError) setEmailError(null);
                    }}
                    editable={!sending}
                    onSubmitEditing={() => void handleSend()}
                  />
                </View>
                {emailError && <Text style={styles.fieldError}>{emailError}</Text>}

                <TouchableOpacity
                  style={[styles.button, sending && styles.buttonDisabled]}
                  onPress={() => void handleSend()}
                  disabled={sending}
                  accessibilityRole="button"
                  accessibilityLabel="Send reset link"
                  accessibilityState={{ disabled: sending, busy: sending }}
                >
                  {sending ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.buttonText}>Send reset link</Text>
                  )}
                </TouchableOpacity>
                {sendError && <Text style={styles.errorText}>{sendError}</Text>}
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
