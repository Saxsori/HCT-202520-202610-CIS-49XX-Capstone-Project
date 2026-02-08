import 'react-native-get-random-values';
import { 
  StyleSheet, 
  View, 
  Button, 
  TextInput, 
  ScrollView, 
  ActivityIndicator 
} from 'react-native';
import { useState } from 'react';
import { ethers, Contract, Wallet, JsonRpcProvider } from 'ethers';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

// Import contract data
import contractAddressData from '../../contracts/contract-address.json';
import contractABI from '../../contracts/MessageStorage.json';

const contractAddress = contractAddressData as { MessageStorage: string };

export default function HomeScreen() {
  const [provider, setProvider] = useState<JsonRpcProvider | null>(null);
  const [contract, setContract] = useState<Contract | null>(null);
  const [signer, setSigner] = useState<Wallet | null>(null);
  const [currentMessage, setCurrentMessage] = useState<string>('');
  const [newMessage, setNewMessage] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [connected, setConnected] = useState<boolean>(false);
  const [account, setAccount] = useState<string>('');

  const HARDHAT_URL = 'http://127.0.0.1:8545';
  const PRIVATE_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';

  const connectToHardhat = async (): Promise<void> => {
    try {
      setLoading(true);
      console.log('🔌 Connecting to Hardhat...');
      
      const newProvider = new JsonRpcProvider(HARDHAT_URL);
      const newSigner = new Wallet(PRIVATE_KEY, newProvider);
      const newContract = new Contract(
        contractAddress.MessageStorage,
        contractABI.abi,
        newSigner
      );
      
      setProvider(newProvider);
      setSigner(newSigner);
      setContract(newContract);
      setAccount(newSigner.address);
      setConnected(true);
      
      await fetchMessage(newContract);
      console.log('✅ Connected successfully!');
      setLoading(false);
    } catch (error) {
      console.error('❌ Error:', error);
      alert('Connection failed! Is Hardhat running?');
      setLoading(false);
    }
  };

  const fetchMessage = async (contractInstance: Contract = contract!): Promise<void> => {
    try {
      setLoading(true);
      const message: string = await contractInstance.getMessage();
      setCurrentMessage(message);
      setLoading(false);
    } catch (error) {
      console.error('❌ Error fetching:', error);
      setLoading(false);
    }
  };

  const updateMessage = async (): Promise<void> => {
    if (!newMessage.trim() || !contract) return;

    try {
      setLoading(true);
      const tx = await contract.setMessage(newMessage);
      await tx.wait();
      await fetchMessage();
      setNewMessage('');
      alert('✅ Message updated!');
      setLoading(false);
    } catch (error) {
      console.error('❌ Error updating:', error);
      alert('Transaction failed!');
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ThemedView style={styles.titleContainer}>
        <ThemedText type="title">Hardhat DApp</ThemedText>
      </ThemedView>

      {!connected ? (
        <ThemedView style={styles.section}>
          <ThemedText style={styles.instructions}>
            Make sure Hardhat is running:{'\n'}
            1. npx hardhat node{'\n'}
            2. npx hardhat run scripts/deploy.ts --network localhost
          </ThemedText>
          <Button 
            title={loading ? "Connecting..." : "Connect to Hardhat"} 
            onPress={connectToHardhat}
            disabled={loading}
          />
        </ThemedView>
      ) : (
        <>
          <ThemedView style={styles.section}>
            <ThemedText type="subtitle">✅ Connected!</ThemedText>
            <ThemedText style={styles.address}>
              {account.substring(0, 10)}...{account.substring(36)}
            </ThemedText>
          </ThemedView>

          <ThemedView style={styles.section}>
            <ThemedText type="subtitle">📥 Receive Data</ThemedText>
            {loading ? (
              <ActivityIndicator size="large" />
            ) : (
              <View style={styles.messageBox}>
                <ThemedText style={styles.message}>{currentMessage}</ThemedText>
              </View>
            )}
            <Button title="🔄 Refresh" onPress={() => fetchMessage()} disabled={loading} />
          </ThemedView>

          <ThemedView style={styles.section}>
            <ThemedText type="subtitle">📤 Send Data</ThemedText>
            <TextInput
              style={styles.input}
              placeholder="New message..."
              value={newMessage}
              onChangeText={setNewMessage}
              editable={!loading}
            />
            <Button 
              title={loading ? "Sending..." : "Send to Blockchain"}
              onPress={updateMessage}
              disabled={loading}
            />
          </ThemedView>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
  },
  titleContainer: {
    marginBottom: 20,
  },
  section: {
    padding: 15,
    marginBottom: 15,
    borderRadius: 10,
  },
  instructions: {
    fontSize: 12,
    marginBottom: 15,
    fontFamily: 'monospace',
  },
  address: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginTop: 5,
  },
  messageBox: {
    padding: 15,
    marginVertical: 10,
    borderRadius: 8,
    backgroundColor: '#e3f2fd',
  },
  message: {
    fontSize: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    padding: 10,
    marginBottom: 10,
    borderRadius: 8,
    minHeight: 60,
  },
});