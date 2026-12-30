Item {
	anchors.fill: parent

	Column {
		width: parent.width
		spacing: 12

		Text {
			color: theme.primarytextcolor
			text: "Monster Smart Lights"
			font.pixelSize: 22
			font.family: "Poppins"
			font.bold: true
		}

		Text {
			width: Math.min(parent.width, 560)
			wrapMode: Text.WordWrap
			color: theme.secondarytextcolor
			text: "Lights on your network are found automatically. If yours isn't, enter its IP address. The serial number is only needed if the IP address alone doesn't work."
			font.pixelSize: 14
			font.family: "Poppins"
		}

		Row {
			spacing: 8

			TextField {
				id: ipField
				width: 170
				height: 44
				color: theme.primarytextcolor
				font.pixelSize: 16
				placeholderText: "192.168.0.10"
			}

			TextField {
				id: serialField
				width: 230
				height: 44
				color: theme.primarytextcolor
				font.pixelSize: 16
				placeholderText: "Serial (optional)"
			}

			Rectangle {
				width: 90
				height: 44
				radius: 5
				color: addArea.containsMouse ? "#46529a" : "#5664b1"

				Text {
					anchors.centerIn: parent
					color: "white"
					text: "Add"
					font.pixelSize: 16
				}

				MouseArea {
					id: addArea
					anchors.fill: parent
					hoverEnabled: true
					onClicked: discovery.addManually(ipField.text, serialField.text)
				}
			}

			Rectangle {
				width: 130
				height: 44
				radius: 5
				color: scanArea.containsMouse ? "#26333f" : "#304152"

				Text {
					anchors.centerIn: parent
					color: "white"
					text: "Search again"
					font.pixelSize: 16
				}

				MouseArea {
					id: scanArea
					anchors.fill: parent
					hoverEnabled: true
					onClicked: discovery.scan()
				}
			}
		}

		Repeater {
			model: service.controllers

			delegate: Rectangle {
				id: card
				property var light: model.modelData.obj

				width: 560
				height: 64
				radius: 6
				color: "#141414"

				Text {
					x: 14
					y: 10
					color: theme.primarytextcolor
					text: card.light.name
					font.pixelSize: 16
					font.bold: true
				}

				Text {
					x: 14
					y: 34
					color: theme.secondarytextcolor
					text: "IP address: " + card.light.ip
					font.pixelSize: 13
				}

				Text {
					anchors.right: parent.right
					anchors.rightMargin: 14
					anchors.verticalCenter: parent.verticalCenter
					color: "#d06a6a"
					text: "Remove"
					font.pixelSize: 14

					MouseArea {
						anchors.fill: parent
						onClicked: discovery.remove(card.light.serial)
					}
				}
			}
		}
	}
}
