ALTER TABLE public.whatsapp_conversations
  ADD COLUMN papel_manual text NULL
  CONSTRAINT whatsapp_conversations_papel_manual_check
  CHECK (papel_manual IN ('lead','prospect','cs','interno','pessoal'));