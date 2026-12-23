import SwiftUI
import StorySproutCore

struct StoryIllustrationView: View {
    let theme: String
    let pageNumber: Int
    let timeOfDay: String
    var imageUrl: String? = nil
    var character: CharacterProfile? = nil
    var serverBaseURL: String = ""

    private var resolvedImageURL: URL? {
        guard let imageUrl, !imageUrl.isEmpty else { return nil }
        if imageUrl.hasPrefix("http://") || imageUrl.hasPrefix("https://") {
            return URL(string: imageUrl)
        }
        let base = serverBaseURL.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
        guard !base.isEmpty else { return nil }
        return URL(string: base + (imageUrl.hasPrefix("/") ? imageUrl : "/\(imageUrl)"))
    }

    private var colors: (skyTop: Color, skyBot: Color, ground: Color, accent: Color, icon: String) {
        switch theme {
        case "space":
            return (Color(red: 0.09, green: 0.11, blue: 0.25), Color(red: 0.20, green: 0.17, blue: 0.42), Color(red: 0.14, green: 0.13, blue: 0.33), .yellow, "sparkles")
        case "ocean":
            return (Color(red: 0.61, green: 0.91, blue: 1.0), Color(red: 0.87, green: 0.97, blue: 1.0), Color(red: 0.08, green: 0.62, blue: 0.72), .orange, "water.waves")
        case "forest":
            return (Color(red: 0.75, green: 0.90, blue: 0.78), Color(red: 0.93, green: 0.98, blue: 0.90), Color(red: 0.25, green: 0.56, blue: 0.36), .orange, "tree.fill")
        case "garden":
            return (Color(red: 0.72, green: 0.91, blue: 1.0), Color(red: 1.0, green: 0.96, blue: 0.84), Color(red: 0.48, green: 0.79, blue: 0.43), .pink, "leaf.fill")
        case "winter":
            return (Color(red: 0.62, green: 0.77, blue: 0.92), Color(red: 0.93, green: 0.97, blue: 1.0), .white, .red, "snowflake")
        case "robot":
            return (Color(red: 0.85, green: 0.91, blue: 1.0), Color(red: 0.94, green: 0.97, blue: 1.0), Color(red: 0.58, green: 0.69, blue: 0.85), .orange, "cpu.fill")
        case "baking":
            return (Color(red: 1.0, green: 0.91, blue: 0.84), Color(red: 1.0, green: 0.97, blue: 0.94), Color(red: 0.90, green: 0.72, blue: 0.61), .orange, "birthday.cake.fill")
        default:
            return (Color(red: 0.72, green: 0.88, blue: 1.0), Color(red: 1.0, green: 0.96, blue: 0.86), Color(red: 0.46, green: 0.78, blue: 0.58), .orange, "sun.max.fill")
        }
    }

    var body: some View {
        if let url = resolvedImageURL {
            AsyncImage(url: url) { phase in
                switch phase {
                case .success(let image):
                    image
                        .resizable()
                        .scaledToFill()
                case .failure:
                    vectorFallbackView
                case .empty:
                    ZStack {
                        vectorFallbackView
                        ProgressView()
                    }
                @unknown default:
                    vectorFallbackView
                }
            }
        } else {
            vectorFallbackView
        }
    }

    private var vectorFallbackView: some View {
        let palette = colors
        return ZStack {
            LinearGradient(
                colors: [palette.skyTop, palette.skyBot],
                startPoint: .top,
                endPoint: .bottom
            )

            GeometryReader { geo in
                let w = geo.size.width
                let h = geo.size.height

                Circle()
                    .fill(theme == "space" || timeOfDay == "night" ? Color.yellow.opacity(0.9) : Color.yellow)
                    .frame(width: 44, height: 44)
                    .position(x: CGFloat(70 + ((pageNumber * 65) % max(80, Int(w) - 120))), y: timeOfDay == "sunset" ? h * 0.42 : h * 0.24)

                Path { path in
                    path.move(to: CGPoint(x: 0, y: h * 0.72))
                    path.addQuadCurve(
                        to: CGPoint(x: w, y: h * 0.68),
                        control: CGPoint(x: w * 0.45, y: h * 0.56)
                    )
                    path.addLine(to: CGPoint(x: w, y: h))
                    path.addLine(to: CGPoint(x: 0, y: h))
                    path.closeSubpath()
                }
                .fill(palette.ground)

                if let character {
                    CartoonHeroBadge(character: character)
                        .position(x: w * 0.36, y: h * 0.58)

                    Image(systemName: palette.icon)
                        .resizable()
                        .scaledToFit()
                        .frame(width: 38, height: 38)
                        .foregroundStyle(palette.accent)
                        .padding(10)
                        .background(.ultraThinMaterial)
                        .clipShape(Circle())
                        .position(x: w * 0.74, y: h * 0.48)
                } else {
                    Image(systemName: palette.icon)
                        .resizable()
                        .scaledToFit()
                        .frame(width: 58, height: 58)
                        .foregroundStyle(palette.accent)
                        .padding(14)
                        .background(.ultraThinMaterial)
                        .clipShape(Circle())
                        .position(x: w * 0.5, y: h * 0.56)
                }
            }
        }
    }
}

struct CartoonHeroBadge: View {
    let character: CharacterProfile

    var body: some View {
        VStack(spacing: 4) {
            ZStack {
                // Hair back
                Circle()
                    .fill(colorFromHex(character.hairColor, fallback: .brown))
                    .frame(width: 62, height: 62)
                    .offset(y: -4)

                // Face
                Circle()
                    .fill(colorFromHex(character.skinTone, fallback: Color(red: 1.0, green: 0.84, blue: 0.73)))
                    .frame(width: 50, height: 50)

                // Hair bangs
                Capsule()
                    .fill(colorFromHex(character.hairColor, fallback: .brown))
                    .frame(width: 44, height: 14)
                    .offset(y: -18)

                // Eyes
                HStack(spacing: 14) {
                    Circle().fill(.black).frame(width: 5, height: 5)
                    Circle().fill(.black).frame(width: 5, height: 5)
                }
                .offset(y: -2)

                if character.hasGlasses {
                    HStack(spacing: 6) {
                        Circle().stroke(.black, lineWidth: 1.8).frame(width: 14, height: 14)
                        Circle().stroke(.black, lineWidth: 1.8).frame(width: 14, height: 14)
                    }
                    .offset(y: -2)
                }

                // Smile
                Capsule()
                    .fill(Color.pink.opacity(0.85))
                    .frame(width: 12, height: 4)
                    .offset(y: 11)
            }

            // Outfit shoulders + Name tag
            Text(character.name)
                .font(.caption2.bold())
                .foregroundStyle(.white)
                .padding(.horizontal, 10)
                .padding(.vertical, 3)
                .background(colorFromHex(character.outfitColor, fallback: .orange))
                .clipShape(Capsule())
        }
    }

    private func colorFromHex(_ hex: String, fallback: Color) -> Color {
        let clean = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        guard clean.count == 6, let val = UInt64(clean, radix: 16) else { return fallback }
        let r = Double((val >> 16) & 0xFF) / 255.0
        let g = Double((val >> 8) & 0xFF) / 255.0
        let b = Double(val & 0xFF) / 255.0
        return Color(red: r, green: g, blue: b)
    }
}
