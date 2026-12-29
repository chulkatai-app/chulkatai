import { useCallback, useEffect, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Animated, {
  Easing,
  FadeInRight,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  ArrowLeft,
  Check,
  Clock,
  ImagePlus,
  MapPin,
  Phone,
  Star,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '@/lib/api/client';
import { saveSalonSetup } from '@/lib/api/manager';
import { pickAndUploadSalonCover } from '@/lib/api/storage';
import {
  AlertBox,
  Button,
  Field,
  Input,
  SafeImage,
} from '@/components/ui/Primitives';
import { TimePicker } from '@/components/ui/TimePicker';
import { formatTimeRange } from '@/lib/format';
import { timeToMinutes } from '@/lib/scheduling';
import { usePalette } from '@/lib/theme';
import { useAppStore, useSession } from '@/store/appStore';

const STEP_COUNT = 3;
const HIGHLIGHT_TAGS = [
  'AC',
  'Walk-ins OK',
  'Parking',
  'bKash / Card',
  'Kids Welcome',
];
const SLOT_PRESETS = ['15', '20', '30', '45'];

function StepDot({
  active,
  done,
  onPress,
}: {
  active: boolean;
  done: boolean;
  onPress?: () => void;
}) {
  const width = useSharedValue(active ? 28 : 10);
  const opacity = useSharedValue(active ? 1 : done ? 0.55 : 1);

  useEffect(() => {
    width.value = withTiming(active ? 28 : 10, {
      duration: 200,
      easing: Easing.out(Easing.cubic),
    });
    opacity.value = withTiming(active ? 1 : done ? 0.55 : 1, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [active, done, width, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    width: width.value,
    opacity: opacity.value,
  }));
  const dot = (
    <Animated.View
      className={`h-1.5 rounded-[3px] ${active || done ? 'bg-brand' : 'bg-line'}`}
      style={animStyle}
    />
  );
  return onPress ? (
    <Pressable onPress={onPress} hitSlop={10}>
      {dot}
    </Pressable>
  ) : (
    dot
  );
}

export default function SetupScreen() {
  const { salon } = useSession();
  const setManager = useAppStore((s) => s.setManager);
  const refreshManager = useAppStore((s) => s.refreshManager);
  const p = usePalette(useAppStore((s) => s.theme));
  const insets = useSafeAreaInsets();
  const isPublished = salon?.account_status === 'Active';
  const sid = salon?.salon_id;

  const [step, setStep] = useState(0);
  const [salonName, setSalonName] = useState(salon?.salon_name ?? '');
  const [area, setArea] = useState(salon?.area ?? '');
  const [salonAddress, setSalonAddress] = useState(salon?.salon_address ?? '');
  const [highlights, setHighlights] = useState<string[]>(() => {
    const raw = (salon?.salon_description ?? '').toLowerCase();
    return HIGHLIGHT_TAGS.filter((tag) => raw.includes(tag.toLowerCase()));
  });
  const [managerName, setManagerName] = useState(salon?.manager_name ?? '');
  const [managerContact, setManagerContact] = useState(
    salon?.manager_contact ?? '',
  );
  const [openingTime, setOpeningTime] = useState(
    (salon?.opening_time ?? '09:00').slice(0, 5),
  );
  const [closingTime, setClosingTime] = useState(
    (salon?.closing_time ?? '22:00').slice(0, 5),
  );
  const initialSlot = String(salon?.avg_slot_time_min ?? 20);
  const [avgSlot, setAvgSlot] = useState(initialSlot);
  const [customSlotMode, setCustomSlotMode] = useState(
    !SLOT_PRESETS.includes(initialSlot),
  );
  const [coverUrl, setCoverUrl] = useState(salon?.salon_logo_url ?? '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const exitSetup = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(sid ? '/(tabs)/manager' : '/(tabs)');
  }, [sid]);

  const handleBack = useCallback(() => {
    setError(null);
    if (step > 0) {
      setStep((cur) => cur - 1);
      return true;
    }
    exitSetup();
    return true;
  }, [step, exitSetup]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [handleBack]);

  const parsedSlot = Number(avgSlot);

  const validateStep = (idx: number): string | null => {
    if (idx === 0) {
      if (!salonName.trim()) return 'Enter your salon name.';
      if (!area.trim()) return 'Enter your area.';
      if (!salonAddress.trim()) return 'Enter your full address.';
    }
    if (idx === 1) {
      if (!managerContact.trim()) return 'Enter a contact phone number.';
      if (timeToMinutes(closingTime) <= timeToMinutes(openingTime)) {
        return 'Closing time must be after opening time.';
      }
      if (!Number.isFinite(parsedSlot) || parsedSlot < 5 || parsedSlot > 180) {
        return 'Slot length must be between 5 and 180 minutes.';
      }
    }
    return null;
  };

  const handleNext = () => {
    const err = validateStep(step);
    if (err) return setError(err);
    setError(null);
    setStep((cur) => Math.min(STEP_COUNT - 1, cur + 1));
  };

  const uploadCover = async () => {
    setError(null);
    setUploading(true);
    try {
      const url = await pickAndUploadSalonCover();
      if (url) setCoverUrl(url);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const save = async (publish: boolean) => {
    setError(null);
    setSavedMsg(null);
    for (const idx of [0, 1]) {
      const err = validateStep(idx);
      if (err) {
        setStep(idx);
        return setError(err);
      }
    }

    setSaving(true);
    try {
      const saved = await saveSalonSetup({
        salon_id: sid || undefined,
        manager_name: managerName,
        manager_contact: managerContact,
        salon_name: salonName,
        salon_address: salonAddress,
        area,
        salon_description: highlights.length
          ? highlights.join(' · ')
          : (salon?.salon_description ?? ''),
        opening_time: openingTime,
        closing_time: closingTime,
        avg_slot_time_min: Math.max(5, Math.min(180, parsedSlot || 20)),
        salon_logo_url: coverUrl || undefined,
        publish,
      });
      setManager(saved);
      await refreshManager(saved.salon_id);
      setSavedMsg(
        publish
          ? isPublished
            ? 'Salon profile updated.'
            : 'Salon is live! Add barbers & services from Dashboard.'
          : 'Draft saved.',
      );
      if (publish) router.replace('/(tabs)/manager');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const isLastStep = step === STEP_COUNT - 1;

  return (
    <View className="bg-card flex-1">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <View
          className="flex-row items-center justify-between px-4 pb-3.5"
          style={{ paddingTop: Math.max(insets.top, 12) + 6 }}
        >
          <Pressable
            onPress={handleBack}
            hitSlop={8}
            className="active:bg-subtle h-9 w-9 items-center justify-center rounded-full"
          >
            <ArrowLeft size={20} color={p.ink} />
          </Pressable>
          <View className="flex-row items-center gap-1.75">
            {[0, 1, 2].map((idx) => (
              <StepDot
                key={idx}
                active={step === idx}
                done={step > idx}
                onPress={
                  isPublished
                    ? () => {
                        setError(null);
                        setStep(idx);
                      }
                    : undefined
                }
              />
            ))}
          </View>
          <View className="w-9" />
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4.5 px-5 pt-1.5 pb-7"
        >
          {error ? (
            <AlertBox
              type="err"
              message={error}
              onDismiss={() => setError(null)}
            />
          ) : null}
          {savedMsg ? (
            <AlertBox
              type="ok"
              message={savedMsg}
              onDismiss={() => setSavedMsg(null)}
            />
          ) : null}

          <Animated.View
            key={step}
            entering={FadeInRight.duration(170).easing(
              Easing.out(Easing.cubic),
            )}
            className="gap-4.5"
          >
            {step === 0 ? (
              <>
                <StepHeading
                  title="Tell us about your salon"
                  subtitle="Customers will see this when browsing nearby shops."
                />
                <Field label="Salon name">
                  <Input
                    value={salonName}
                    onChangeText={setSalonName}
                    placeholder="e.g. Classic Cut Studio"
                  />
                </Field>
                <Field label="Area">
                  <Input
                    value={area}
                    onChangeText={setArea}
                    placeholder="e.g. Zindabazar, Sylhet"
                  />
                </Field>
                <Field label="Full address">
                  <Input
                    value={salonAddress}
                    onChangeText={setSalonAddress}
                    placeholder="House / road / landmark"
                  />
                </Field>
                <View className="gap-2">
                  <Text className="text-ink text-xs font-bold">
                    Highlights{' '}
                    <Text className="text-muted font-medium">(optional)</Text>
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {HIGHLIGHT_TAGS.map((tag) => {
                      const active = highlights.includes(tag);
                      return (
                        <Pressable
                          key={tag}
                          onPress={() =>
                            setHighlights((prev) =>
                              prev.includes(tag)
                                ? prev.filter((t) => t !== tag)
                                : [...prev, tag],
                            )
                          }
                          className={`rounded-full border px-3 py-1.75 ${
                            active
                              ? 'border-brand bg-brand-soft'
                              : 'border-line bg-card'
                          }`}
                        >
                          <Text
                            className={`text-xs font-semibold ${active ? 'text-brand' : 'text-ink-soft'}`}
                          >
                            {tag}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </>
            ) : null}

            {step === 1 ? (
              <>
                <StepHeading
                  title="Contact & hours"
                  subtitle="Set your phone number, shop hours, and average slot length."
                />
                <View className="flex-row gap-2.5">
                  <View className="flex-1">
                    <Field label="Owner name">
                      <Input
                        value={managerName}
                        onChangeText={setManagerName}
                        placeholder="Your name"
                      />
                    </Field>
                  </View>
                  <View className="flex-1">
                    <Field label="Phone">
                      <Input
                        value={managerContact}
                        onChangeText={setManagerContact}
                        keyboardType="phone-pad"
                        placeholder="01711223344"
                      />
                    </Field>
                  </View>
                </View>
                <Field label="Opening time">
                  <TimePicker value={openingTime} onChange={setOpeningTime} />
                </Field>
                <Field label="Closing time">
                  <TimePicker value={closingTime} onChange={setClosingTime} />
                </Field>
                <View className="gap-2.25">
                  <Text className="text-ink text-xs font-bold">
                    Average slot length
                  </Text>
                  <View className="flex-row gap-1.75">
                    {SLOT_PRESETS.map((val) => {
                      const active = !customSlotMode && avgSlot === val;
                      return (
                        <Pressable
                          key={val}
                          onPress={() => {
                            setCustomSlotMode(false);
                            setAvgSlot(val);
                          }}
                          className={`h-9.5 flex-1 items-center justify-center rounded-[10px] ${
                            active ? 'bg-ink' : 'bg-subtle'
                          }`}
                        >
                          <Text
                            className={`text-[12.5px] font-bold ${active ? 'text-on-ink' : 'text-ink'}`}
                          >
                            {val}m
                          </Text>
                        </Pressable>
                      );
                    })}
                    <Pressable
                      onPress={() => setCustomSlotMode(true)}
                      className={`h-9.5 flex-[1.2] items-center justify-center rounded-[10px] ${
                        customSlotMode ? 'bg-brand' : 'bg-subtle'
                      }`}
                    >
                      <Text
                        className={`text-[12.5px] font-bold ${customSlotMode ? 'text-white' : 'text-ink'}`}
                      >
                        Custom
                      </Text>
                    </Pressable>
                  </View>
                  {customSlotMode ? (
                    <Input
                      value={avgSlot}
                      onChangeText={(t) => setAvgSlot(t.replace(/\D/g, ''))}
                      keyboardType="number-pad"
                      placeholder="Enter minutes (5–180)"
                    />
                  ) : null}
                </View>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <StepHeading
                  title="Looks ready to go"
                  subtitle="Add a photo and preview how customers see your salon."
                />
                <View className="border-line bg-card elevation-sm overflow-hidden rounded-[18px] border-[0.5px]">
                  <View className="relative">
                    <SafeImage
                      uri={coverUrl}
                      height={180}
                      borderRadius={0}
                      useSalonFallback
                    />
                    <Pressable
                      disabled={uploading}
                      onPress={() => void uploadCover()}
                      className={`absolute right-3 bottom-3 flex-row items-center gap-1.5 rounded-full bg-black/70 px-3.25 py-2 active:opacity-80 ${
                        uploading ? 'opacity-75' : ''
                      }`}
                    >
                      <ImagePlus size={14} color="#ffffff" />
                      <Text className="text-xs font-bold text-white">
                        {uploading ? 'Uploading…' : 'Change photo'}
                      </Text>
                    </Pressable>
                  </View>
                  <View className="gap-2.5 p-3.75">
                    <View className="flex-row items-center justify-between gap-2.5">
                      <Text
                        numberOfLines={1}
                        className="text-ink flex-1 text-[17.5px] font-extrabold"
                      >
                        {salonName || 'Your Salon'}
                      </Text>
                      <View className="flex-row items-center gap-0.75">
                        <Star size={13} color="#f59e0b" fill="#f59e0b" />
                        <Text className="text-ink text-[12.5px] font-bold">
                          {salon?.rating ? salon.rating.toFixed(1) : 'New'}
                        </Text>
                      </View>
                    </View>
                    <View className="gap-1.5">
                      <PreviewMeta
                        icon={<MapPin size={14} color={p.muted} />}
                        text={`${area} · ${salonAddress}`}
                      />
                      <PreviewMeta
                        icon={<Clock size={14} color={p.muted} />}
                        text={`${formatTimeRange(openingTime, closingTime)} · ${avgSlot} min slots`}
                      />
                      <PreviewMeta
                        icon={<Phone size={14} color={p.muted} />}
                        text={managerContact}
                      />
                    </View>
                    {highlights.length > 0 ? (
                      <View className="flex-row flex-wrap gap-1.5 pt-1">
                        {highlights.map((tag) => (
                          <View
                            key={tag}
                            className="bg-subtle rounded-full px-2.25 py-1"
                          >
                            <Text className="text-ink-soft text-[11px] font-semibold">
                              {tag}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                </View>
                <Text className="text-muted text-center text-xs leading-[17px]">
                  JPG, PNG, or WebP · Max 5MB
                  {!isPublished
                    ? '\nAdd barbers & services right after publishing.'
                    : ''}
                </Text>
              </>
            ) : null}
          </Animated.View>
        </ScrollView>

        <View
          className="border-line bg-card flex-row gap-2.5 border-t-[0.5px] px-5 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 16) }}
        >
          <Button
            title="Save draft"
            variant="outline"
            size="lg"
            className="flex-[0.85]"
            loading={saving}
            onPress={() => void save(false)}
          />
          <Button
            title={
              isLastStep ? (isPublished ? 'Save changes' : 'Publish') : 'Next'
            }
            size="lg"
            className={isLastStep ? 'flex-[1.25]' : 'flex-1'}
            loading={isLastStep && saving}
            icon={
              isLastStep && !isPublished ? (
                <Check size={15} color="#ffffff" strokeWidth={2.6} />
              ) : undefined
            }
            onPress={isLastStep ? () => void save(true) : handleNext}
          />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const StepHeading = ({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) => (
  <View className="gap-1">
    <Text className="text-ink text-[25px] font-extrabold tracking-[-0.5px]">
      {title}
    </Text>
    <Text className="text-muted text-[13.5px]">{subtitle}</Text>
  </View>
);

const PreviewMeta = ({
  icon,
  text,
}: {
  icon: React.ReactNode;
  text: string;
}) => (
  <View className="flex-row items-center gap-1.75">
    {icon}
    <Text numberOfLines={1} className="text-muted flex-1 text-[13px]">
      {text}
    </Text>
  </View>
);
