// What the group functions refuse with (`20270502120000_chat_groups.sql`), as the sentences of docs/plans/groups.md
// (§ UI, Errors). `translateChatError` (data/chat.ts) asks this list after its own, so a group's refusal reads
// the same wherever it surfaces. The database raises each as the key.

export const GROUP_RULES: Array<{ match: string; sentence: string }> = [
  { match: 'group_unavailable', sentence: 'Diese Gruppe gibt es nicht mehr.' },
  { match: 'group_mute_invalid', sentence: 'Diese Zeit ist schon vorbei.' },
  { match: 'group_not_admin', sentence: 'Das dürfen nur Admins.' },
  { match: 'group_not_allowed', sentence: 'Vervollständige zuerst dein Profil, dann kannst du Gruppen nutzen.' },
  { match: 'group_member_hidden', sentence: 'Dieses Mitglied kannst du gerade nicht hinzufügen.' },
  { match: 'group_member_unavailable', sentence: 'Dieses Mitglied kannst du gerade nicht hinzufügen.' },
  { match: 'group_title_invalid', sentence: 'Gib der Gruppe einen Namen mit höchstens 60 Zeichen.' },
  { match: 'group_members_too_few', sentence: 'Wähle mindestens zwei aus.' },
  { match: 'group_too_many', sentence: 'Eine Gruppe hat höchstens 30 Mitglieder.' },
  { match: 'group_not_connected', sentence: 'Dieses Mitglied kannst du gerade nicht hinzufügen.' },
  { match: 'group_full', sentence: 'Diese Gruppe ist voll.' },
  { match: 'group_rate_limited', sentence: 'Du hast heute schon viele Gruppen erstellt. Versuch es morgen wieder.' },
  { match: 'group_remove_self', sentence: 'Dich selbst nimmst du über „Gruppe verlassen“ heraus.' },
  { match: 'group_last_admin', sentence: 'Die Gruppe braucht mindestens einen Admin.' },
  // Conversation state (D2) and communities (D4).
  { match: 'group_leave_required', sentence: 'Eine Gruppe kannst du nicht ausblenden. Verlass sie stattdessen.' },
  { match: 'group_removed', sentence: 'Du bist nicht mehr in dieser Gruppe. Ein Admin muss dich erneut hinzufügen.' },
  { match: 'community_not_allowed', sentence: 'Das ist in einer Community nicht möglich.' },
  { match: 'group_description_invalid', sentence: 'Gib eine Beschreibung mit 1 bis 200 Zeichen an.' },
  { match: 'group_client_id_conflict', sentence: 'Das hat nicht geklappt. Bitte versuch es noch einmal.' },
  { match: 'group_photo_invalid', sentence: 'Dieses Bild können wir nicht als Gruppenbild nehmen. Bitte wähle ein anderes.' },
  { match: 'group_photo_missing', sentence: 'Das Bild ist nicht angekommen. Bitte versuch es noch einmal.' },
  { match: 'group_client_id_required', sentence: 'Das hat nicht geklappt. Bitte versuch es noch einmal.' },
  { match: 'call_needs_joiner', sentence: 'Erstellen kannst du den Gruppenchat, sobald jemand dabei ist.' },
  { match: 'book_join_first', sentence: 'Tippe zuerst auf „Ich bin dabei“.' },
  { match: 'book_chat_closed', sentence: 'Zu diesem Aufruf kommt gerade niemand neu in den Gruppenchat.' },
  { match: 'book_chat_removed', sentence: 'Du bist nicht mehr in diesem Gruppenchat.' },
  { match: 'book_chat_author_only', sentence: 'Das darf nur, wer den Aufruf gepostet hat.' },
  { match: 'message_phone_group', sentence: 'Deine Nummer teilst du nur in Chats zu zweit.' },
  // Buddy reads (`20270509120000_buddy_reads.sql`).
  { match: 'buddy_read_limit', sentence: 'Höchstens drei Buddy-Reads gleichzeitig in einer Gruppe.' },
  { match: 'buddy_chapter_has_comments', sentence: 'Ein Kapitel mit Kommentaren lässt sich nicht entfernen.' },
  { match: 'buddy_read_archived', sentence: 'Dieser Buddy-Read ist archiviert.' },
  { match: 'message_chapter_kind', sentence: 'Sprachnachrichten gehören in den Gruppenchat.' },
  { match: 'buddy_read_unavailable', sentence: 'Diesen Buddy-Read gibt es nicht mehr.' },
  { match: 'buddy_chapter_unavailable', sentence: 'Dieses Kapitel gibt es nicht mehr.' },
  { match: 'message_chapter_unavailable', sentence: 'Dieses Kapitel gibt es nicht mehr.' },
  { match: 'buddy_chapters_locked', sentence: 'Die Einteilung lässt sich nicht mehr ändern, es gibt schon Kommentare.' },
  { match: 'buddy_chapters_invalid', sentence: 'Bitte gib zwischen 1 und 100 Kapitel an.' },
  { match: 'buddy_mark_invalid', sentence: 'Dieses Kapitel gibt es nicht.' },
  { match: 'buddy_read_book_invalid', sentence: 'Dieses Buch konnte nicht übernommen werden. Bitte prüf die Angaben.' },
  { match: 'message_spoiler_unavailable', sentence: 'Die Spoiler-Markierung gibt es nur bei Kommentaren zu einem Kapitel.' },
  { match: 'message_book_chapter_invalid', sentence: 'Dieses Kapitel passt nicht zu dem Buch.' },
  { match: 'buddy_read_client_id', sentence: 'Das hat nicht geklappt. Bitte versuch es noch einmal.' },
]

/** The keys, for tests and the parity doc. */
export const GROUP_ERROR_KEYS = GROUP_RULES.map((rule) => rule.match)
