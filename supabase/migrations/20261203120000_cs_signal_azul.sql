-- Cor azul da sinaleira (regra da Talita, 03/12/2026).
-- Sicredi é ilimitada (sem teto de crédito) e passa a usar AZUL no lugar de VERDE.
-- É a única conta com essa cor. Fica em migration própria: ALTER TYPE ... ADD VALUE
-- não pode ser usado na mesma transação em que o valor novo é referenciado.

ALTER TYPE public.cs_signal ADD VALUE IF NOT EXISTS 'azul';
