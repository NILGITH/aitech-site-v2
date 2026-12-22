export type ChatRoom = { room_id: string; kind: 'direct' | 'group' | 'auto'; name: string | null; other_id: string | null; last_message_at: string; last_body: string | null; last_sender: string | null; last_sender_id: string | null; unread: number; members: number }
export type ChatPerson = { user_id: string; name: string }
export type ChatTopic = { id: string; title: string; created_at: string }
export type ChatMsg = { id: string; topic_id: string | null; user_id: string | null; kind: 'text' | 'auto'; body: string; reply_to: string | null; created_at: string; sender: string }
export type ChatRoomData = { messages: ChatMsg[]; topics: ChatTopic[]; members: { user_id: string; name: string; role: string }[]; me_role: string }
