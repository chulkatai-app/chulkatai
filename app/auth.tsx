import { type ComponentRef, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  type TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Store,
  User,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getSignedInCustomer,
  getSignedInManager,
  sendEmailOtp,
  signInPassword,
  signUpPassword,
} from '@/lib/api/auth';
import { fetchCustomerBookings } from '@/lib/api/bookings';
import { errorMessage } from '@/lib/api/client';
import { fetchManagerData } from '@/lib/api/manager';
import { registerDevicePushToken } from '@/lib/api/push';
import {
  AlertBox,
  Button,
  Field,
  Input,
  Logo,
} from '@/components/ui/Primitives';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthScreen() {
  const params = useLocalSearchParams<{ role?: string }>();
  const role: 'customer' | 'manager' =
    params.role === 'manager' ? 'manager' : 'customer';
  const isManager = role === 'manager';

  const p = usePalette(useAppStore((s) => s.theme));
  const insets = useSafeAreaInsets();

  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const ageRef = useRef<ComponentRef<typeof TextInput>>(null);
  const phoneRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [error, setError] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [useOtp, setUseOtp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [linkSent, setLinkSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const passwordValid = password.length >= 8;
  const remaining = 8 - password.length;

  const hydrate = async () => {
    const store = useAppStore.getState();
    if (isManager) {
      const { salon, needsSetup } = await getSignedInManager();
      store.setManager(salon);
      if (salon.salon_id)
        store.setManagerData(await fetchManagerData(salon.salon_id));
      void registerDevicePushToken();
      return router.replace(needsSetup ? '/(tabs)/setup' : '/(tabs)/manager');
    }
    const profile = await getSignedInCustomer();
    store.setCustomer(profile);
    store.setCustomerBookings(await fetchCustomerBookings(profile.customer_id));
    void registerDevicePushToken();
    router.back();
  };

  const submit = async () => {
    Keyboard.dismiss();
    setError(null);
    const trimmedEmail = email.trim();
    if (!EMAIL_RE.test(trimmedEmail))
      return setError('Enter a valid email address.');

    const parsedAge = Number(age);
    if (
      isNew &&
      !isManager &&
      (!fullName.trim() ||
        !phone.trim() ||
        !Number.isInteger(parsedAge) ||
        parsedAge < 1 ||
        parsedAge > 120)
    ) {
      return setError('Enter a valid name, age (1–120), and phone number.');
    }
    if (!useOtp && !password) return setError('Enter your password.');

    setBusy(true);
    try {
      if (useOtp) {
        await sendEmailOtp(
          role,
          trimmedEmail,
          !isManager && isNew
            ? {
                full_name: fullName.trim(),
                age: parsedAge,
                phone_number: phone.trim(),
              }
            : undefined,
        );
        return setLinkSent(true);
      }

      if (isNew) {
        if (isManager && (!fullName.trim() || !phone.trim())) {
          throw new Error('Enter manager name and contact phone.');
        }
        if (!passwordValid)
          throw new Error('Password must be at least 8 characters.');
        const { needsConfirmation } = await signUpPassword(role, {
          email: trimmedEmail,
          password,
          full_name: fullName.trim(),
          phone_number: phone.trim(),
          ...(isManager ? {} : { age: parsedAge }),
        });
        if (needsConfirmation) return setLinkSent(true);
      } else {
        await signInPassword(trimmedEmail, password);
      }
      await hydrate();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const heading = isNew
    ? isManager
      ? 'List your salon'
      : 'Create your account'
    : isManager
      ? 'Manager sign in'
      : 'Welcome back';

  const submitLabel = useOtp
    ? 'Send sign-in link'
    : isNew
      ? isManager
        ? 'Continue to setup'
        : 'Create account'
      : 'Sign in';

  return (
    <View className="bg-card flex-1">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <View
          className="flex-row items-center justify-between px-4 pb-2"
          style={{ paddingTop: Math.max(insets.top, 14) + 4 }}
        >
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            className="bg-subtle h-9.5 w-9.5 items-center justify-center rounded-full active:opacity-70"
          >
            <ArrowLeft size={18} color={p.ink} />
          </Pressable>
          <View className="bg-subtle flex-row items-center gap-1.25 rounded-full px-2.75 py-1.25">
            {isManager ? (
              <Store size={12} color={p.brand} />
            ) : (
              <User size={12} color={p.brand} />
            )}
            <Text className="text-ink text-[11.5px] font-bold">
              {isManager ? 'Salon Partner' : 'Customer'}
            </Text>
          </View>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="grow gap-5.5 px-5.5 pt-5"
          contentContainerStyle={{
            paddingBottom: Math.max(insets.bottom, 24) + 12,
          }}
        >
          <View className="gap-2">
            <Logo width={136} height={32} />
            <Text className="text-ink mt-1.5 text-[26px] font-extrabold tracking-[-0.5px]">
              {heading}
            </Text>
            <Text className="text-muted text-[13.5px] leading-[19px]">
              {isManager
                ? 'Manage bookings, barbers, and live queue from one place.'
                : 'Book your barber and follow your live queue position.'}
            </Text>
          </View>

          <View className="border-border flex-row gap-6 border-b">
            {[
              { val: false, label: 'Sign in' },
              {
                val: true,
                label: isManager ? 'Register salon' : 'Create account',
              },
            ].map((item) => {
              const active = isNew === item.val;
              return (
                <Pressable
                  key={item.label}
                  disabled={linkSent || busy}
                  onPress={() => {
                    setIsNew(item.val);
                    if (isManager && item.val) setUseOtp(false);
                    setLinkSent(false);
                    setError(null);
                  }}
                  className={`border-b-[2.5px] pb-2.5 ${active ? 'border-ink' : 'border-transparent'}`}
                >
                  <Text
                    className={`text-sm ${active ? 'text-ink font-extrabold' : 'text-muted font-semibold'}`}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {error ? (
            <AlertBox
              type="err"
              message={error}
              onDismiss={() => setError(null)}
            />
          ) : null}

          {linkSent ? (
            <View className="gap-3">
              <AlertBox
                type="ok"
                message={`Confirmation link sent to ${email.trim()}. Open it, then tap below.`}
              />
              <Button
                title="I confirmed my email"
                size="lg"
                loading={busy}
                onPress={() => {
                  setError(null);
                  setBusy(true);
                  void hydrate()
                    .catch((err) => setError(errorMessage(err)))
                    .finally(() => setBusy(false));
                }}
              />
              <Button
                title="Use another email"
                variant="outline"
                disabled={busy}
                onPress={() => setLinkSent(false)}
              />
            </View>
          ) : (
            <View className="gap-3.5">
              <Field label="Email">
                <Input
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType={useOtp && !isNew ? 'done' : 'next'}
                  onSubmitEditing={() => {
                    if (!useOtp) passwordRef.current?.focus();
                    else if (isNew) nameRef.current?.focus();
                    else void submit();
                  }}
                  placeholder={
                    isManager ? 'manager@salon.com' : 'you@example.com'
                  }
                />
              </Field>

              {!useOtp ? (
                <Field label="Password">
                  <View className="relative">
                    <Input
                      ref={passwordRef}
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete={isNew ? 'new-password' : 'current-password'}
                      textContentType={isNew ? 'newPassword' : 'password'}
                      returnKeyType={isNew ? 'next' : 'done'}
                      onSubmitEditing={() =>
                        isNew ? nameRef.current?.focus() : void submit()
                      }
                      placeholder="Minimum 8 characters"
                      className="pr-11"
                    />
                    <Pressable
                      onPress={() => setShowPassword((v) => !v)}
                      hitSlop={8}
                      accessibilityLabel={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                      className="absolute top-0 right-3 bottom-0 justify-center"
                    >
                      {showPassword ? (
                        <EyeOff size={18} color={p.muted} />
                      ) : (
                        <Eye size={18} color={p.muted} />
                      )}
                    </Pressable>
                  </View>
                  {isNew && password.length > 0 ? (
                    <View className="flex-row items-center gap-1.25 pt-0.5">
                      {passwordValid ? (
                        <Check
                          size={12}
                          color={p.successText}
                          strokeWidth={2.8}
                        />
                      ) : null}
                      <Text
                        className={`text-[11.5px] font-semibold ${passwordValid ? 'text-success-text' : 'text-muted'}`}
                      >
                        {passwordValid
                          ? 'Password length looks good'
                          : `${remaining} more character${remaining === 1 ? '' : 's'} needed`}
                      </Text>
                    </View>
                  ) : null}
                </Field>
              ) : null}

              {isNew ? (
                <>
                  <Field
                    label={isManager ? 'Owner / manager name' : 'Full name'}
                  >
                    <Input
                      ref={nameRef}
                      value={fullName}
                      onChangeText={setFullName}
                      autoComplete="name"
                      textContentType="name"
                      returnKeyType="next"
                      onSubmitEditing={() =>
                        (isManager ? phoneRef : ageRef).current?.focus()
                      }
                      placeholder={isManager ? 'Mahmud Hasan' : 'Your name'}
                    />
                  </Field>
                  <View className="flex-row gap-2.5">
                    {!isManager ? (
                      <View className="flex-[0.7]">
                        <Field label="Age">
                          <Input
                            ref={ageRef}
                            value={age}
                            onChangeText={(t) =>
                              setAge(t.replace(/\D/g, '').slice(0, 3))
                            }
                            keyboardType="number-pad"
                            returnKeyType="next"
                            onSubmitEditing={() => phoneRef.current?.focus()}
                            placeholder="24"
                          />
                        </Field>
                      </View>
                    ) : null}
                    <View className="flex-[1.3]">
                      <Field label="Phone">
                        <Input
                          ref={phoneRef}
                          value={phone}
                          onChangeText={setPhone}
                          keyboardType="phone-pad"
                          autoComplete="tel"
                          textContentType="telephoneNumber"
                          returnKeyType="done"
                          onSubmitEditing={() => void submit()}
                          placeholder="01711223344"
                        />
                      </Field>
                    </View>
                  </View>
                </>
              ) : null}

              <View className="mt-1.5 gap-3">
                <Button
                  title={submitLabel}
                  size="lg"
                  loading={busy}
                  onPress={() => void submit()}
                />
                {!isManager || !isNew ? (
                  <Pressable
                    onPress={() => {
                      setUseOtp((v) => !v);
                      setError(null);
                    }}
                    className="items-center py-1.5"
                  >
                    <Text className="text-muted text-[12.5px] font-semibold">
                      {useOtp
                        ? 'Sign in with password instead'
                        : 'Use passwordless email link'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          )}

          <View className="mt-auto items-center pt-4.5">
            <Pressable
              onPress={() => {
                setError(null);
                setLinkSent(false);
                setPassword('');
                setShowPassword(false);
                router.setParams({ role: isManager ? 'customer' : 'manager' });
              }}
              hitSlop={8}
            >
              <Text className="text-muted text-[12.5px]">
                {isManager ? 'Booking a haircut? ' : 'Own a salon? '}
                <Text className="text-brand font-bold">
                  {isManager ? 'Customer sign in' : 'Salon Partner portal'}
                </Text>
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
