import {
  type ComponentRef,
  type ReactNode,
  type Ref,
  useEffect,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Text,
  TextInput,
  View,
  type PressableProps,
  type TextInputProps,
} from 'react-native';
import { Image } from 'expo-image';
import Animated, { Easing, FadeIn, ZoomIn } from 'react-native-reanimated';
import { AlertCircle, CheckCircle2, Scissors, X } from 'lucide-react-native';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/appStore';

const LOGO_LIGHT = require('../../assets/chulkatai-logo-light.svg');
const LOGO_DARK = require('../../assets/chulkatai-logo-dark.svg');
const DEFAULT_SALON_IMG = require('../../assets/default-salon.jpg');

export function Logo({
  width = 136,
  height = 32,
}: {
  width?: number;
  height?: number;
}) {
  const isDark = useAppStore((s) => s.theme) === 'dark';
  return (
    <Image
      source={isDark ? LOGO_DARK : LOGO_LIGHT}
      style={{ width, height }}
      contentFit="contain"
      contentPosition="left center"
    />
  );
}

const BUTTON_SIZE = {
  sm: { box: 'h-8.5 px-3', text: 'text-xs' },
  md: { box: 'h-10 px-3.5', text: 'text-xs' },
  lg: { box: 'h-11.5 px-4.5', text: 'text-sm' },
} as const;

const BUTTON_VARIANT = {
  primary: { box: 'bg-brand', text: 'text-white' },
  dark: { box: 'bg-ink', text: 'text-on-ink' },
  outline: { box: 'border border-line bg-card', text: 'text-ink' },
  ghost: { box: 'bg-transparent', text: 'text-ink' },
  danger: {
    box: 'border border-danger-line bg-transparent',
    text: 'text-danger-fg',
  },
  dangerSolid: { box: 'bg-brand', text: 'text-white' },
  success: { box: 'bg-emerald-600', text: 'text-white' },
} as const;

type ButtonVariant = keyof typeof BUTTON_VARIANT;

export function Button({
  title,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  style,
  className = '',
  ...rest
}: {
  title: string;
  variant?: ButtonVariant;
  size?: keyof typeof BUTTON_SIZE;
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  className?: string;
} & Omit<PressableProps, 'children'>) {
  const p = usePalette(useAppStore((s) => s.theme));
  const v = BUTTON_VARIANT[variant];
  const sz = BUTTON_SIZE[size];
  const spinnerColor =
    variant === 'outline' || variant === 'ghost'
      ? p.ink
      : variant === 'dark'
        ? p.isDark
          ? '#18191d'
          : '#ffffff'
        : variant === 'danger'
          ? p.isDark
            ? '#fb7185'
            : '#be123c'
          : '#ffffff';

  return (
    <Pressable
      disabled={disabled || loading}
      className={`flex-row items-center justify-center gap-1.5 rounded-xl active:opacity-80 ${sz.box} ${v.box} ${disabled || loading ? 'opacity-50' : ''} ${className}`}
      style={typeof style === 'function' ? undefined : style}
      {...rest}
    >
      {loading ? <ActivityIndicator size="small" color={spinnerColor} /> : icon}
      <Text numberOfLines={1} className={`font-bold ${sz.text} ${v.text}`}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-1.5">
      <Text className="text-ink text-xs font-bold">{label}</Text>
      {children}
    </View>
  );
}

export function Input({
  className = '',
  ref,
  ...rest
}: TextInputProps & {
  className?: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const p = usePalette(useAppStore((s) => s.theme));
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={p.muted}
      className={`border-line bg-card text-ink h-11 rounded-xl border px-3.5 text-sm ${className}`}
      {...rest}
    />
  );
}

export function Chip({
  label,
  active,
  icon,
  right,
  size = 'md',
  onPress,
}: {
  label: string;
  active: boolean;
  icon?: ReactNode;
  right?: ReactNode;
  size?: 'sm' | 'md';
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className={`flex-row items-center gap-1.5 rounded-full ${
        size === 'sm' ? 'px-2.75 py-1.25' : 'px-3.5 py-2'
      } ${active ? 'bg-ink' : 'bg-subtle'}`}
    >
      {icon}
      <Text
        className={`${size === 'sm' ? 'text-[11.5px]' : 'text-xs'} font-bold ${
          active ? 'text-on-ink' : 'text-ink'
        }`}
      >
        {label}
      </Text>
      {right}
    </Pressable>
  );
}

export function CardGroup({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View className="border-line bg-card overflow-hidden rounded-2xl border-[0.5px]">
      <View className="border-line flex-row items-center justify-between border-b-[0.5px] px-3.5 py-3">
        <Text className="text-ink text-[14.5px] font-bold">
          {title} <Text className="text-muted font-medium">({count})</Text>
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

export function EmptyRow({ text }: { text: string }) {
  return (
    <Text className="text-muted py-6.5 text-center text-[12.5px]">{text}</Text>
  );
}

export function AlertBox({
  type,
  message,
  onDismiss,
  autoDismissMs,
}: {
  type: 'ok' | 'err';
  message: string;
  onDismiss?: () => void;
  autoDismissMs?: number;
}) {
  const p = usePalette(useAppStore((s) => s.theme));
  const isOk = type === 'ok';
  const delay = autoDismissMs ?? (onDismiss ? (isOk ? 3000 : 4500) : 0);

  useEffect(() => {
    if (!onDismiss || delay <= 0) return;
    const t = setTimeout(onDismiss, delay);
    return () => clearTimeout(t);
  }, [message, type, delay, onDismiss]);

  const Icon = isOk ? CheckCircle2 : AlertCircle;
  const fg = isOk
    ? p.isDark
      ? '#6ee7b7'
      : '#166534'
    : p.isDark
      ? '#fca5a5'
      : '#9e1c20';

  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      className={`flex-row items-center gap-2 rounded-xl px-3.5 py-2.5 ${
        isOk ? 'bg-alert-ok-bg' : 'bg-alert-err-bg'
      }`}
    >
      <Icon size={16} color={fg} />
      <Text
        className={`flex-1 text-[12.5px] leading-[17px] font-semibold ${
          isOk ? 'text-alert-ok-fg' : 'text-alert-err-fg'
        }`}
      >
        {message}
      </Text>
      {onDismiss ? (
        <Pressable onPress={onDismiss} hitSlop={8}>
          <X size={14} color={fg} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const BADGE_TONE: Record<string, string> = {
  Pending: 'bg-warn-bg text-warn-text',
  Waiting: 'bg-warn-bg text-warn-text',
  Rescheduled: 'bg-warn-bg text-warn-text',
  Confirmed: 'bg-success-bg text-success-text',
  Active: 'bg-success-bg text-success-text',
  Completed: 'bg-success-bg text-success-text',
  'In Service': 'bg-info-bg text-info-text',
  Arrived: 'bg-info-bg text-info-text',
  Rejected: 'bg-danger-bg text-danger-text',
  Cancelled: 'bg-subtle text-muted',
  Inactive: 'bg-subtle text-muted',
};

export function StatusBadge({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const [bg, fg] = (BADGE_TONE[status] ?? 'bg-subtle text-ink').split(' ');
  return (
    <View className={`rounded-full px-2.5 py-0.75 ${bg}`}>
      <Text className={`text-[11px] font-bold ${fg}`}>{label ?? status}</Text>
    </View>
  );
}

export function SafeImage({
  uri,
  width,
  height,
  borderRadius = 12,
  useSalonFallback = false,
}: {
  uri?: string | null;
  width?: number | `${number}%`;
  height?: number | `${number}%`;
  borderRadius?: number;
  useSalonFallback?: boolean;
}) {
  const p = usePalette(useAppStore((s) => s.theme));
  const [errored, setErrored] = useState(false);
  const frame = {
    width: width ?? ('100%' as const),
    height: height ?? 160,
    borderRadius,
  };

  if (uri && !errored && /^https?:\/\//.test(uri)) {
    return (
      <Image
        source={{ uri }}
        style={frame}
        contentFit="cover"
        transition={180}
        onError={() => setErrored(true)}
      />
    );
  }
  if (useSalonFallback) {
    return (
      <Image source={DEFAULT_SALON_IMG} style={frame} contentFit="cover" />
    );
  }
  return (
    <View className="bg-subtle items-center justify-center" style={frame}>
      <Scissors size={20} color={p.brand} />
    </View>
  );
}

export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Keep',
  destructive = true,
  loading = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={onCancel}
    >
      <View className="flex-1 items-center justify-center px-7">
        <Pressable className="absolute inset-0" onPress={onCancel}>
          <Animated.View
            entering={FadeIn.duration(130)}
            className="absolute inset-0 bg-black/50"
          />
        </Pressable>
        <Animated.View
          entering={ZoomIn.duration(150)
            .easing(Easing.out(Easing.cubic))
            .withInitialValues({ transform: [{ scale: 0.94 }] })}
          className="border-line bg-card elevation-lg w-full max-w-85 gap-3.5 rounded-[18px] border-[0.5px] p-5"
        >
          <View className="gap-1.5">
            <Text className="text-ink text-[17px] font-extrabold">{title}</Text>
            <Text className="text-muted text-[13.5px] leading-[19px]">
              {message}
            </Text>
          </View>
          <View className="flex-row gap-2.5 pt-0.5">
            <Button
              title={cancelLabel}
              variant="outline"
              className="flex-1"
              disabled={loading}
              onPress={onCancel}
            />
            <Button
              title={confirmLabel}
              variant={destructive ? 'dangerSolid' : 'dark'}
              className="flex-1"
              loading={loading}
              onPress={onConfirm}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
