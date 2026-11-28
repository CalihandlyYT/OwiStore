//
//  OwiTheme.swift
//  OwiStore
//
//  Visual identity for OwiStore: palette, backgrounds, logo mark and shared components.
//

import SwiftUI
import UIKit

enum OwiTheme {
    // Brand palette
    static let violetUI = UIColor(red: 0x7C / 255, green: 0x5C / 255, blue: 0xFF / 255, alpha: 1)
    static let purpleUI = UIColor(red: 0xB0 / 255, green: 0x48 / 255, blue: 0xFF / 255, alpha: 1)
    static let pinkUI = UIColor(red: 0xFF / 255, green: 0x5C / 255, blue: 0x9E / 255, alpha: 1)
    static let inkUI = UIColor(red: 0x1C / 255, green: 0x0E / 255, blue: 0x40 / 255, alpha: 1)

    static let violet = Color(violetUI)
    static let purple = Color(purpleUI)
    static let pink = Color(pinkUI)
    static let ink = Color(inkUI)

    static let brandGradient = LinearGradient(
        colors: [violet, purple, pink],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )

    static let buttonGradient = LinearGradient(
        colors: [violet, purple],
        startPoint: .leading,
        endPoint: .trailing
    )

    static func roundedUIFont(size: CGFloat, weight: UIFont.Weight) -> UIFont {
        let base = UIFont.systemFont(ofSize: size, weight: weight)
        guard let descriptor = base.fontDescriptor.withDesign(.rounded) else {
            return base
        }
        return UIFont(descriptor: descriptor, size: size)
    }

    /// Global UIKit appearance: rounded titles in navigation bars, branded tint in tab bar.
    @MainActor
    static func applyAppearance() {
        let navAppearance = UINavigationBarAppearance()
        navAppearance.configureWithDefaultBackground()
        navAppearance.largeTitleTextAttributes = [
            .font: roundedUIFont(size: 34, weight: .heavy)
        ]
        navAppearance.titleTextAttributes = [
            .font: roundedUIFont(size: 17, weight: .bold)
        ]
        let navTransparent = UINavigationBarAppearance()
        navTransparent.configureWithTransparentBackground()
        navTransparent.largeTitleTextAttributes = navAppearance.largeTitleTextAttributes
        navTransparent.titleTextAttributes = navAppearance.titleTextAttributes

        let navBar = UINavigationBar.appearance()
        navBar.standardAppearance = navAppearance
        navBar.compactAppearance = navAppearance
        navBar.scrollEdgeAppearance = navTransparent

        let itemAppearance = UITabBarItemAppearance()
        itemAppearance.selected.iconColor = violetUI
        itemAppearance.selected.titleTextAttributes = [
            .foregroundColor: violetUI,
            .font: roundedUIFont(size: 10, weight: .bold)
        ]
        itemAppearance.normal.titleTextAttributes = [
            .font: roundedUIFont(size: 10, weight: .medium)
        ]

        let tabAppearance = UITabBarAppearance()
        tabAppearance.configureWithDefaultBackground()
        tabAppearance.stackedLayoutAppearance = itemAppearance
        tabAppearance.inlineLayoutAppearance = itemAppearance
        tabAppearance.compactInlineLayoutAppearance = itemAppearance

        let tabBar = UITabBar.appearance()
        tabBar.standardAppearance = tabAppearance
        tabBar.scrollEdgeAppearance = tabAppearance
        tabBar.tintColor = violetUI
    }
}

// MARK: - Background

/// Soft aurora glow behind content. Static (no animation) to stay cheap while scrolling.
struct OwiBackground: View {
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        GeometryReader { proxy in
            let width = proxy.size.width
            ZStack {
                Color(UIColor.systemGroupedBackground)

                Circle()
                    .fill(OwiTheme.violet.opacity(colorScheme == .dark ? 0.45 : 0.28))
                    .frame(width: width * 1.1, height: width * 1.1)
                    .blur(radius: 90)
                    .offset(x: -width * 0.35, y: -width * 0.75)

                Circle()
                    .fill(OwiTheme.pink.opacity(colorScheme == .dark ? 0.32 : 0.2))
                    .frame(width: width * 0.9, height: width * 0.9)
                    .blur(radius: 90)
                    .offset(x: width * 0.45, y: -width * 0.55)
            }
            .frame(width: proxy.size.width, height: proxy.size.height, alignment: .top)
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
    }
}

// MARK: - Logo

/// The OwiStore owl, drawn with shapes so it scales crisply at any size.
struct OwiLogoMark: View {
    var size: CGFloat = 56
    var onGradient = true

    var body: some View {
        let u = size / 100
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.27, style: .continuous)
                .fill(onGradient ? AnyShapeStyle(OwiTheme.brandGradient) : AnyShapeStyle(Color.white.opacity(0.2)))

            ZStack {
                OwiEarShape()
                    .fill(Color.white)
                    .frame(width: 62 * u, height: 22 * u)
                    .offset(y: -25 * u)
                RoundedRectangle(cornerRadius: 26 * u, style: .continuous)
                    .fill(Color.white)
                    .frame(width: 60 * u, height: 54 * u)
                    .offset(y: 7 * u)
                HStack(spacing: 4 * u) {
                    OwiEye(size: 24 * u)
                    OwiEye(size: 24 * u)
                }
                .offset(y: 5 * u)
                OwiBeakShape()
                    .fill(OwiTheme.violet)
                    .frame(width: 7 * u, height: 7 * u)
                    .offset(y: 21 * u)
            }
        }
        .frame(width: size, height: size)
        .shadow(color: OwiTheme.violet.opacity(onGradient ? 0.35 : 0), radius: size * 0.15, y: size * 0.06)
        .accessibilityHidden(true)
    }
}

private struct OwiEye: View {
    let size: CGFloat
    var body: some View {
        ZStack {
            Circle().fill(OwiTheme.violet)
            Circle().fill(OwiTheme.ink).frame(width: size * 0.6, height: size * 0.6)
            Circle().fill(Color.white)
                .frame(width: size * 0.2, height: size * 0.2)
                .offset(x: size * 0.11, y: -size * 0.12)
        }
        .frame(width: size, height: size)
    }
}

private struct OwiEarShape: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        // left tuft
        p.move(to: CGPoint(x: rect.minX, y: rect.maxY))
        p.addLine(to: CGPoint(x: rect.minX + rect.width * 0.03, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.minX + rect.width * 0.36, y: rect.maxY))
        p.closeSubpath()
        // right tuft
        p.move(to: CGPoint(x: rect.maxX, y: rect.maxY))
        p.addLine(to: CGPoint(x: rect.maxX - rect.width * 0.03, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX - rect.width * 0.36, y: rect.maxY))
        p.closeSubpath()
        return p
    }
}

private struct OwiBeakShape: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: rect.minX, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
        p.closeSubpath()
        return p
    }
}

// MARK: - Home hero

struct OwiHeroAction: Identifiable {
    var id: String { title }
    let title: String
    let systemImage: String
    let action: () -> Void
}

/// Gradient card on top of the library: brand, app count and quick actions.
struct OwiHeroCard: View {
    let appCount: Int
    let actions: [OwiHeroAction]

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 14) {
                OwiLogoMark(size: 54, onGradient: false)
                VStack(alignment: .leading, spacing: 2) {
                    Text("OwiStore")
                        .font(.system(size: 26, weight: .heavy, design: .rounded))
                        .foregroundColor(.white)
                    Text("owi.home.appCount %lld".localizeWithFormat(appCount))
                        .font(.system(size: 14, weight: .semibold, design: .rounded))
                        .foregroundColor(.white.opacity(0.85))
                }
                Spacer(minLength: 0)
            }

            if !actions.isEmpty {
                HStack(spacing: 10) {
                    ForEach(actions) { item in
                        Button(action: item.action) {
                            VStack(spacing: 6) {
                                Image(systemName: item.systemImage)
                                    .font(.system(size: 18, weight: .bold))
                                Text(item.title)
                                    .font(.system(size: 12, weight: .bold, design: .rounded))
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.7)
                            }
                            .foregroundColor(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .background(
                                RoundedRectangle(cornerRadius: 16, style: .continuous)
                                    .fill(Color.white.opacity(0.18))
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: 16, style: .continuous)
                                    .strokeBorder(Color.white.opacity(0.25), lineWidth: 1)
                            )
                        }
                        .buttonStyle(OwiPressableStyle())
                    }
                }
            }
        }
        .padding(18)
        .background(
            ZStack {
                OwiTheme.brandGradient
                // glossy highlight
                Circle()
                    .fill(Color.white.opacity(0.22))
                    .frame(width: 220, height: 220)
                    .blur(radius: 50)
                    .offset(x: -120, y: -90)
            }
        )
        .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
        .shadow(color: OwiTheme.violet.opacity(0.35), radius: 18, x: 0, y: 10)
    }
}

/// Section title used above lists ("Library", "Hidden apps").
struct OwiSectionTitle: View {
    let title: String
    var body: some View {
        HStack {
            Text(title)
                .font(.system(size: 22, weight: .heavy, design: .rounded))
            Spacer()
        }
    }
}

/// Button style that gently shrinks on press.
struct OwiPressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.95 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.7), value: configuration.isPressed)
    }
}

/// Branded header shown at the top of Settings.
struct OwiSettingsHeader: View {
    let versionText: String

    var body: some View {
        VStack(spacing: 10) {
            OwiLogoMark(size: 76)
            Text("OwiStore")
                .font(.system(size: 26, weight: .heavy, design: .rounded))
                .foregroundStyle(OwiTheme.brandGradient)
            Text(versionText)
                .font(.system(size: 13, weight: .medium, design: .rounded))
                .foregroundColor(.secondary)
            Text("owi.settings.basedOn".loc)
                .font(.system(size: 12, design: .rounded))
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
    }
}
