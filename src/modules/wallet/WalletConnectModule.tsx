import { useEffect } from 'react';
import {
  TonConnectUIProvider,
  useTonConnectUI,
  useTonWallet,
} from '@tonconnect/ui-react';
import { beginCell } from '@ton/core';

/** Sends a Gram payment from the connected wallet and returns the signed BOC. */
export type GramPayer = {
  address: string;
  pay: (nanoton: number, comment: string) => Promise<string>;
};

interface WalletConnectionControllerProps {
  actionRequest: number;
  receivingWallet: string;
  onConnectionChange: (connected: boolean) => void;
  onPayerChange: (payer: GramPayer | null) => void;
}

interface WalletConnectModuleProps extends WalletConnectionControllerProps {
  manifestUrl: string;
}

function buildCommentPayload(comment: string): string {
  // The payment reference travels as a text comment so the Worker can match
  // the transfer to the intent it quoted.
  return beginCell().storeUint(0, 32).storeStringTail(comment).endCell().toBoc().toString('base64');
}

function WalletConnectionController({
  actionRequest,
  receivingWallet,
  onConnectionChange,
  onPayerChange,
}: WalletConnectionControllerProps) {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  useEffect(() => {
    onConnectionChange(Boolean(wallet));
  }, [wallet, onConnectionChange]);

  useEffect(() => {
    const address = wallet?.account?.address;
    if (!address) {
      onPayerChange(null);
      return;
    }
    onPayerChange({
      address,
      pay: async (nanoton, comment) => {
        if (!receivingWallet) throw new Error('Gram payments are not available right now.');
        const result = await tonConnectUI.sendTransaction({
          validUntil: Math.floor(Date.now() / 1000) + 300,
          messages: [
            {
              address: receivingWallet,
              amount: String(nanoton),
              payload: buildCommentPayload(comment),
            },
          ],
        });
        return result?.boc || '';
      },
    });
  }, [wallet, receivingWallet, tonConnectUI, onPayerChange]);

  useEffect(() => {
    if (actionRequest === 0) return;

    let active = true;
    void (async () => {
      try {
        await tonConnectUI.connectionRestored;
        if (!active) return;
        if (tonConnectUI.wallet) {
          await tonConnectUI.disconnect();
        } else {
          await tonConnectUI.openSingleWalletModal('telegram-wallet');
        }
      } catch (error) {
        console.error(
          tonConnectUI.wallet ? 'Wallet disconnect error:' : 'Wallet connect error:',
          error,
        );
      }
    })();

    return () => {
      active = false;
    };
  }, [actionRequest, tonConnectUI]);

  return null;
}

export default function WalletConnectModule({
  manifestUrl,
  actionRequest,
  receivingWallet,
  onConnectionChange,
  onPayerChange,
}: WalletConnectModuleProps) {
  return (
    <TonConnectUIProvider
      manifestUrl={manifestUrl}
      walletsListConfiguration={{
        includeWallets: [
          {
            appName: 'telegram-wallet',
            name: 'Wallet',
            imageUrl: 'https://config.ton.org/assets/telegram_wallet.png',
            aboutUrl: 'https://wallet.tg/',
            universalLink: 'https://t.me/wallet?attach=wallet',
            bridgeUrl: 'https://walletbot.me/tonconnect-bridge/bridge',
            platforms: ['ios', 'android', 'macos', 'windows', 'linux'],
          },
        ],
      }}
    >
      <WalletConnectionController
        actionRequest={actionRequest}
        receivingWallet={receivingWallet}
        onConnectionChange={onConnectionChange}
        onPayerChange={onPayerChange}
      />
    </TonConnectUIProvider>
  );
}
