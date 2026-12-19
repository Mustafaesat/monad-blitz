export const CONTRACT_ADDRESS = "0xba4151d1E89654c6A5272E51EA3AAFf120d1D3f4";

export const CONTRACT_ABI = [
  {
    inputs: [{ internalType: "uint256", name: "_minutes", type: "uint256" }],
    name: "completeSession",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: "address", name: "user", type: "address" },
      { indexed: false, internalType: "uint256", name: "minutesFocused", type: "uint256" },
      { indexed: false, internalType: "uint256", name: "earnedXp", type: "uint256" },
    ],
    name: "SessionCompleted",
    type: "event",
  },
  {
    inputs: [{ internalType: "address", name: "_user", type: "address" }],
    name: "getUserStats",
    outputs: [
      { internalType: "uint256", name: "totalMinutes", type: "uint256" },
      { internalType: "uint256", name: "totalSessions", type: "uint256" },
      { internalType: "uint256", name: "xp", type: "uint256" },
    ],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [{ internalType: "address", name: "", type: "address" }],
    name: "stats",
    outputs: [
      { internalType: "uint256", name: "totalMinutes", type: "uint256" },
      { internalType: "uint256", name: "totalSessions", type: "uint256" },
      { internalType: "uint256", name: "xp", type: "uint256" },
    ],
    stateMutability: "view",
    type: "function",
  },
];

export const STAKE_FOCUS_ADDRESS = "0xdfF7492042b96C674afD1050f2C81E3ae041eBc3" as `0x${string}`;
export const STAKE_FOCUS_ABI = [
  // Remix'ten kopyaladığınız ABI array'ini buraya yapıştırın
  [
	{
		"anonymous": false,
		"inputs": [
			{
				"indexed": true,
				"internalType": "bytes32",
				"name": "roomKey",
				"type": "bytes32"
			},
			{
				"indexed": true,
				"internalType": "address",
				"name": "user",
				"type": "address"
			},
			{
				"indexed": false,
				"internalType": "uint8",
				"name": "epoch",
				"type": "uint8"
			}
		],
		"name": "CheckInRecorded",
		"type": "event"
	},
	{
		"anonymous": false,
		"inputs": [
			{
				"indexed": true,
				"internalType": "bytes32",
				"name": "roomKey",
				"type": "bytes32"
			},
			{
				"indexed": true,
				"internalType": "address",
				"name": "user",
				"type": "address"
			},
			{
				"indexed": false,
				"internalType": "uint256",
				"name": "amount",
				"type": "uint256"
			}
		],
		"name": "PayoutClaimed",
		"type": "event"
	},
	{
		"anonymous": false,
		"inputs": [
			{
				"indexed": true,
				"internalType": "bytes32",
				"name": "roomKey",
				"type": "bytes32"
			},
			{
				"indexed": true,
				"internalType": "address",
				"name": "user",
				"type": "address"
			},
			{
				"indexed": false,
				"internalType": "uint256",
				"name": "amount",
				"type": "uint256"
			},
			{
				"indexed": false,
				"internalType": "uint256",
				"name": "newPool",
				"type": "uint256"
			},
			{
				"indexed": false,
				"internalType": "uint256",
				"name": "endsAt",
				"type": "uint256"
			}
		],
		"name": "RoomJoined",
		"type": "event"
	},
	{
		"anonymous": false,
		"inputs": [
			{
				"indexed": true,
				"internalType": "address",
				"name": "user",
				"type": "address"
			},
			{
				"indexed": false,
				"internalType": "uint256",
				"name": "minutesFocused",
				"type": "uint256"
			},
			{
				"indexed": false,
				"internalType": "uint256",
				"name": "earnedXp",
				"type": "uint256"
			}
		],
		"name": "SessionCompleted",
		"type": "event"
	},
	{
		"anonymous": false,
		"inputs": [
			{
				"indexed": true,
				"internalType": "bytes32",
				"name": "roomKey",
				"type": "bytes32"
			},
			{
				"indexed": true,
				"internalType": "address",
				"name": "user",
				"type": "address"
			},
			{
				"indexed": false,
				"internalType": "uint256",
				"name": "slashedAmount",
				"type": "uint256"
			}
		],
		"name": "StakeForfeited",
		"type": "event"
	},
	{
		"inputs": [
			{
				"internalType": "bytes32",
				"name": "",
				"type": "bytes32"
			},
			{
				"internalType": "address",
				"name": "",
				"type": "address"
			}
		],
		"name": "checkIns",
		"outputs": [
			{
				"internalType": "uint8",
				"name": "",
				"type": "uint8"
			}
		],
		"stateMutability": "view",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "bytes32",
				"name": "roomKey",
				"type": "bytes32"
			}
		],
		"name": "claimPayout",
		"outputs": [],
		"stateMutability": "nonpayable",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "bytes32",
				"name": "",
				"type": "bytes32"
			},
			{
				"internalType": "address",
				"name": "",
				"type": "address"
			}
		],
		"name": "claimed",
		"outputs": [
			{
				"internalType": "bool",
				"name": "",
				"type": "bool"
			}
		],
		"stateMutability": "view",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "uint256",
				"name": "_minutes",
				"type": "uint256"
			}
		],
		"name": "completeSession",
		"outputs": [],
		"stateMutability": "nonpayable",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "bytes32",
				"name": "roomKey",
				"type": "bytes32"
			}
		],
		"name": "forfeitRoom",
		"outputs": [],
		"stateMutability": "nonpayable",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "bytes32",
				"name": "",
				"type": "bytes32"
			},
			{
				"internalType": "address",
				"name": "",
				"type": "address"
			}
		],
		"name": "forfeited",
		"outputs": [
			{
				"internalType": "bool",
				"name": "",
				"type": "bool"
			}
		],
		"stateMutability": "view",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "address",
				"name": "_user",
				"type": "address"
			}
		],
		"name": "getUserStats",
		"outputs": [
			{
				"internalType": "uint256",
				"name": "totalMinutes",
				"type": "uint256"
			},
			{
				"internalType": "uint256",
				"name": "totalSessions",
				"type": "uint256"
			},
			{
				"internalType": "uint256",
				"name": "xp",
				"type": "uint256"
			}
		],
		"stateMutability": "view",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "bytes32",
				"name": "roomKey",
				"type": "bytes32"
			},
			{
				"internalType": "uint256",
				"name": "stakeAmount",
				"type": "uint256"
			},
			{
				"internalType": "uint256",
				"name": "durationSeconds",
				"type": "uint256"
			}
		],
		"name": "joinRoom",
		"outputs": [],
		"stateMutability": "payable",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "bytes32",
				"name": "",
				"type": "bytes32"
			},
			{
				"internalType": "address",
				"name": "",
				"type": "address"
			}
		],
		"name": "joined",
		"outputs": [
			{
				"internalType": "bool",
				"name": "",
				"type": "bool"
			}
		],
		"stateMutability": "view",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "bytes32",
				"name": "roomKey",
				"type": "bytes32"
			},
			{
				"internalType": "uint8",
				"name": "epoch",
				"type": "uint8"
			}
		],
		"name": "recordCheckIn",
		"outputs": [],
		"stateMutability": "nonpayable",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "bytes32",
				"name": "",
				"type": "bytes32"
			}
		],
		"name": "rooms",
		"outputs": [
			{
				"internalType": "uint256",
				"name": "stakeAmount",
				"type": "uint256"
			},
			{
				"internalType": "uint256",
				"name": "poolBalance",
				"type": "uint256"
			},
			{
				"internalType": "uint256",
				"name": "activeCount",
				"type": "uint256"
			},
			{
				"internalType": "uint256",
				"name": "endsAt",
				"type": "uint256"
			},
			{
				"internalType": "bool",
				"name": "finalized",
				"type": "bool"
			}
		],
		"stateMutability": "view",
		"type": "function"
	},
	{
		"inputs": [
			{
				"internalType": "address",
				"name": "",
				"type": "address"
			}
		],
		"name": "stats",
		"outputs": [
			{
				"internalType": "uint256",
				"name": "totalMinutes",
				"type": "uint256"
			},
			{
				"internalType": "uint256",
				"name": "totalSessions",
				"type": "uint256"
			},
			{
				"internalType": "uint256",
				"name": "xp",
				"type": "uint256"
			}
		],
		"stateMutability": "view",
		"type": "function"
	}
]
] as const;