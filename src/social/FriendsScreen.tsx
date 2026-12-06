import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useLocalData } from '@/local/LocalDataProvider';
import type { TripRepository } from '@/local/repository';
import { assertStorage, saveErrorMessage } from '@/local/media';
import { useProfile } from '@/profile/ProfileProvider';
import { useLocalQuery } from '@/features/use-local-query';
import { Button, Chip, Empty, Feedback, Field, Page, palette, ui } from '@/features/ui';
const requests = (repo: TripRepository) => repo.listRequests();
export default function FriendsScreen() {
    const repo = useLocalData();
    const { profile } = useProfile();
    const { value: pending, error } = useLocalQuery(requests, []);
    const [tab, setTab] = useState('friends');
    const [username, setUsername] = useState('');
    const [adding, setAdding] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    async function saveRequest() { if (busy)
        return; setBusy(true); setMessage(''); try {
        assertStorage();
        await repo.queueFriendRequest(username, profile?.username ?? '');
        setUsername('');
        setTab('requests');
        setMessage('Saved on this phone. The friend request has not been sent.');
    }
    catch (failure) {
        setMessage(saveErrorMessage(failure));
    }
    finally {
        setBusy(false);
    } }
    return <Page title="Your people"><View style={ui.row}>{[['friends', 'Friends'], ['requests', `Requests · ${pending.length}`]].map(([key, label]) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => setTab(key)} style={[ui.button, { flex: 1, backgroundColor: tab === key ? palette.yellow : palette.lavender }]}><Text style={ui.button_text}>{label}</Text></Pressable>)}</View>
    <Feedback text={message || error}/>{tab === 'friends' ? <Empty symbol="☺" title="A little better together" body="Your confirmed friends will appear here when sharing is connected. You can save a friend request now."/> : <>
      <Text style={ui.label}>Outgoing · not sent</Text>{pending.length === 0 && <Empty symbol="✉" title="No pending requests" body="Save a username below to prepare a friend request."/>}
      {pending.map(request => <View style={ui.card} key={request.id}><Text style={ui.title}>@{request.username}</Text><Chip text="Saved · not sent"/><Text style={ui.small}>Account not verified yet.</Text><Button title="Cancel request" secondary disabled={busy} onPress={() => { setBusy(true); void repo.cancelFriendRequest(request.id).catch(failure => setMessage(saveErrorMessage(failure))).finally(() => setBusy(false)); }}/></View>)}
      <Text style={ui.small}>Incoming requests and Accept/Decline will become available when the service is connected.</Text>
    </>}
    {adding && <View style={ui.card}><Field label="Friend's username" placeholder="e.g. jamie01" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} editable={!busy}/><Text style={ui.small}>Usernames will be checked with the server later. Saving here does not send a request or share your location.</Text><Button title="Save friend request" busy={busy} onPress={() => { void saveRequest(); }}/></View>}
    <Button title={adding ? 'Close add friend' : '＋ Add friend'} secondary={adding} disabled={busy} onPress={() => setAdding(value => !value)}/>
  </Page>;
}
